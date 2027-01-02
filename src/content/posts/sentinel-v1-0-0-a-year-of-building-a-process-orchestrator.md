---
title: 'Sentinel v1.0.0: A Year of Building a Process Orchestrator'
description: >-
  Architecture notes, Linux process edge cases, a 10,500-line scope cut,
  mutation testing, and multi-channel packaging from taking Sentinel to v1.0.0
date: 2026-12-29
lang: en
tags:
  - python
  - journey
  - project
  - devlog
  - open-source
  - developer-experience
sources: []
is-preview: false
---
On December 6, 2025, I pushed the initial commit of **Sentinel**, a lightweight, language-agnostic local process runner written in Python. Just over a year and 305 commits later, on December 27, 2026, I tagged **v1.0.0** (17 releases and 2 release candidates, 19 git tags in total). I built it alongside my first year of Computer Engineering because I wanted to take a project past the prototype stage and deal with process groups, PID reuse, concurrent state writes, mutation testing, and real package distribution across PyPI, Nix, Fedora COPR, and GitHub Releases.

There is also an unexpected turn near the end of that timeline. By `v0.3.4` in early December 2026, Sentinel had grown a FastAPI web dashboard, a Prometheus metrics server, SSH remote management, Docker and Podman wrappers, `cgroups v2` resource limits, HTTP/TCP health checks, and CPU/memory cluster autoscaling. Right before `v1.0.0`, I deleted more than 10,500 lines of that code in a single branch and narrowed the project down to what it actually does best.

Here is what a typical local session with `v1.0.0` looks like:

```bash
# Start a multi-service stack from sentinel.toml
sentinel up

# Inspect recorded processes without mutating state
sentinel list
sentinel status api

# Watch live CPU, memory, and group status in the terminal
sentinel dash --once

# Hand a service off to systemd when it needs to survive reboots
sentinel unit systemd api
```

![Live terminal recording of sentinel up starting a multi-service stack followed by sentinel dash](/uploads/sentinel-v1-0-0-a-year-of-building-a-process-orchestrator/sentinel-dash.gif)
*Starting a stack from `sentinel.toml` and watching live process and group status with `sentinel dash`.*

What follows is a technical walkthrough of the design decisions that survived to `v1.0.0`, the Linux edge cases that broke my early assumptions, why I cut half the codebase right before release, and the packaging snags that ate most of the final stretch.

## Why Build This (and Why Python 3.14?)

Most tools for running background processes sit at opposite ends of a spectrum. Some are tied to one language ecosystem, like PM2 for Node. Others expect containers, root privileges, or full system service files just to run a local database alongside a worker process.

Sentinel sits in the local workflow between a plain terminal tab and `systemd`. You point it at any command on your current host, give it a name or declare a stack in `sentinel.toml`, and inspect rotated stdout and stderr logs. Groups share environment variables, explicit clusters scale up or down manually, and when a service stops being temporary and needs boot persistence or resource isolation, Sentinel generates a `systemd` user unit so you can hand it off cleanly.

People regularly ask why I wrote a process runner in Python instead of Go or Rust.

If my main goal had been a single static binary with minimal idle memory, Go or Rust would have made sense. I picked Python (targeting `>=3.14` for PEP 695/758 syntax and clean `uv`/Fedora 44+ packaging, a compatibility trade-off I revisit at the end) for three practical reasons:

1. **Fast architectural changes.** Across 17 releases, the hard problems were state transitions and OS semantics, while CPU throughput was never a bottleneck. Being able to reorganize the whole package layout in an afternoon mattered while the design was still moving.
2. **Direct access to POSIX primitives.** Advisory locks (`fcntl.flock`), process groups (`os.killpg`), atomic renames (`os.replace`), and `/proc` inspection via `psutil` are kernel interfaces. Calling them from Python still forces you to deal with real kernel behavior, while keeping the runtime dependency list down to four packages: `psutil`, `pyyaml`, `rich`, and `typer`.
3. **I/O wait.** The very nature of this tool is heavily I/O bounded, therefore the performance focus is not on the CLI itself.

In `v1.0.0`, the codebase is split into two packages under `src/`: `sentinel_core` holds all domain logic with zero CLI imports, and `sentinel_cli` is a thin Typer and Rich layer on top. Inside `sentinel_core`, imports are strictly directional across four layers:

![Sentinel v1.0.0 layered architecture showing sentinel_cli calling down through four sentinel_core layers to \~/.sentinel/ on disk](/uploads/sentinel-v1-0-0-a-year-of-building-a-process-orchestrator/architecture.svg)
*Directional package layers inside `sentinel_core` and the local state files under `~/.sentinel/`.*

One small guardrail that paid off immediately is `tests/core/test_layers.py`. It parses every Python module under `sentinel_core` with the standard library `ast` module and fails CI if any package imports from a higher rank. That 57-line test stopped circular imports from creeping back in during the pre-1.0 cleanup. Real restrictions such as this one, enforced programmatically and on CI, make all the difference on larger codebases and when working with **AI agents**.

## State and Concurrency Without a Database

The moment you have both an interactive CLI (`sentinel run`, `sentinel stop`, `sentinel up`) and a detached background daemon scanning every five seconds, multiple OS processes are reading and writing the same state at the same time.

Many tools reach for SQLite or a long-running IPC server over a Unix socket. I avoided both because I wanted `~/.sentinel/state.json` to remain plain, inspectable text that works even when the daemon is off, and I wanted upgrades to avoid database migration scripts. An old `v0.3.4` state file still loads in `v1.0.0` without running any migration command: unknown fields from removed features are ignored on load, and the obsolete `remotes` bucket is dropped on the next save.

Coordinating plain JSON across processes safely takes two mechanisms in `src/sentinel_core/state/store.py`:

* **Re-entrant advisory locking (`state.json.lock`).** Every read-modify-write lifecycle function is wrapped in a `@serialized` decorator that acquires an exclusive `fcntl.flock` lock and reloads state from disk before mutating it. Inside a single process, a `threading.RLock` plus a `_lock_depth` counter makes the lock re-entrant so top-level operations like `start_process` can call nested registry mutations without deadlocking on themselves.
* **Atomic write and replace (`state.json`).** Writing directly to `state.json` risks leaving half-written JSON if a process is killed mid-write. Sentinel writes to a temporary file created in the same directory, flushes and calls `os.fsync()`, then swaps it into place with `os.replace()`.

Here is the actual locking and atomic write implementation from `src/sentinel_core/state/store.py`:

```python
	def _atomic_write(self, data: dict[str, Any]) -> None:
		self.state_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
		fd, tmp_name = tempfile.mkstemp(dir=self.state_dir, prefix=f".{STATE_FILENAME}.", suffix=".tmp")
		try:
			with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
				json.dump(data, tmp_file, indent=2, ensure_ascii=False)
				tmp_file.flush()
				os.fsync(tmp_file.fileno())
			os.replace(tmp_name, self.state_file)
		except BaseException:
			with suppress(OSError):
				os.unlink(tmp_name)
			raise

	@contextmanager
	def locked(self) -> Generator[None]:
		import fcntl

		# Lifecycle operations call registry mutations while holding this lock.
		with self._mutex:
			if self._lock_depth:
				yield
				return
			self.state_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
			with open(self.lock_file, "a") as lock_file:
				fcntl.flock(lock_file, fcntl.LOCK_EX)
				self._lock_depth += 1
				try:
					yield
				finally:
					self._lock_depth -= 1
					fcntl.flock(lock_file, fcntl.LOCK_UN)
```

Two details here turned out to be essential in practice. First, passing `dir=self.state_dir` to `tempfile.mkstemp` is mandatory because `os.replace` is only atomic on POSIX when source and target live on the same filesystem. Putting the temp file in `/tmp` often crosses a `tmpfs` mount boundary and fails with `EXDEV`. Second, `_read_guarded()` uses a double-checked corruption guard: if an unlocked read hits a `JSONDecodeError`, it acquires the writer lock and re-reads before moving the file aside to `state.json.corrupt-<timestamp>`. Without that second check, a reader catching a brief transient error could rename away a valid file that another writer just committed.

## Linux Process Edge Cases That Broke Early Assumptions

Once Sentinel moved past launching simple single commands, a handful of Linux timing windows and kernel behaviors started breaking naive assumptions.

### Process Groups and Zombie Rescans

Sentinel spawns commands with `shell=True` and `start_new_session=True`, which puts each managed command at the head of its own process group (`pgid == pid`). When you run `sentinel stop`, `src/sentinel_core/process/signals.py` sends `SIGTERM` to the whole process group with `os.killpg` instead of signaling only the leader PID. That ensures children of compound commands like `cmd1 && cmd2` or background subshells shut down too, and a guard explicitly refuses to signal Sentinel's own `os.getpgrp()`.

Waiting for a process group to exit is trickier than calling `os.killpg(pid, 0)` once. A process handling `SIGTERM` can still fork a child before exiting, and dead children remain visible as zombies until reaped. `_terminate_pid_if_alive` scans `psutil.process_iter()` for any process whose `os.getpgid()` still matches, reaps zombies with `proc.wait(timeout=0)`, and waits for two consecutive empty scans before returning. If anything in the group is still alive after 10 seconds, it escalates to `SIGKILL` with a 2-second deadline.

### PID Reuse and the Fork-Exec Race

A numeric PID in `state.json` stops being trustworthy the moment a process dies, because the kernel eventually recycles PIDs. Sending `SIGTERM` to a recycled PID would kill an unrelated process on the user's machine.

Sentinel records `psutil.Process(pid).create_time()` immediately on launch and verifies an exact match in `src/sentinel_core/process/identity.py` before inspecting or signaling a PID. For legacy records created before `create_time` was stored, `managed_process()` falls back to verifying the command line, comparing working directories via `os.path.samefile` (so symlinked or bind-mounted paths still match), checking that `pgid == pid`, and checking that the kernel creation time is not later than the recorded start timestamp plus one `SC_CLK_TCK`. If any check fails, Sentinel raises `ProcessIdentityError` and leaves the process untouched.

While testing this path, I hit the fork-exec window. Between `fork()` and `exec()`, a new child already exists in `/proc` with a valid PID, yet `/proc/<pid>/cmdline` is completely empty. If a dependent process starts immediately or an identity check inspects the child in that window, `cmdline()` returns `[]`. Sentinel handles this in two places: `_cmdline_after_exec()` polls briefly (up to 100 ms in 10 ms increments) before giving up on an empty argv, and `_confirm_started()` waits for `argv` to populate before `batch_start_processes` launches the next dependent in a `depends_on` chain.

That exact settle window later surfaced a real multi-architecture CI bug on Fedora COPR: inside the slower `fedora-rawhide-aarch64` build chroot, the recorded start timestamp drifted more than one second past the kernel creation time, causing the exec-race acceptance test to fall outside the settle window until I pinned the fixture's creation time to the recorded start.

### Secrets and Environment Isolation

When `sentinel up` loads a stack with `secrets_file = "secrets.env"`, commands can reference variables like `${API_TOKEN}`. `start_process` validates that every referenced variable resolves before spawning and injects the resolved environment into the child, while `state.json` stores only the `${API_TOKEN}` placeholder and the path to the secrets file. Secret values never hit `state.json`.

I also snapshot `base_env` at process launch so restarts reuse the original environment. That prevents a subtle bug where `sentinel daemon start`, launched later from a different shell or minimal environment, would overwrite a restarted process's `PATH` or virtual environment with the daemon's own variables.

## Building Everything, Then Cutting 10,500 Lines for v1.0.0

Between `v0.1.0` in January 2026 and `v0.3.4` in December 2026, I kept adding features that sounded useful for a "complete" process orchestrator:

* **`v0.1.3` to `v0.1.5`:** HTTP and TCP health checks, `nice` and `ionice` priority flags, log rotation, startup timeouts, and `--user` switching.
* **`v0.2.1+fix` to `v0.2.6`:** Startup script generators for systemd, SysV `init.d`, and Windows, plus remote SSH management, Prometheus metrics export, and log following.
* **`v0.3.1` to `v0.3.3`:** A FastAPI + uvicorn + Jinja2 web dashboard with live Server-Sent Events and control endpoints, CPU/memory cluster autoscaling with custom cooldown policies, and Docker/Podman process wrappers.
* **`v0.3.4`:** Native `cgroups v2` resource limits (`--cpus`, `--memory`, `--pids-limit`) and `secrets_file` support.

Building those subsystems taught me a ton about Linux internals. Implementing `cgroups v2` in `v0.3.4` meant parsing `/proc/self/cgroup` to locate the caller's unified hierarchy path, writing `cpu.max` on a 100,000-microsecond period along with `memory.max` and `pids.max` into a leaf cgroup, and running straight into the kernel's "no internal processes" rule and `systemd` `Delegate=yes` constraints. Building the Docker and Podman wrapper in `v0.3.2` meant inspecting commands for shell operators and prefixing single commands with `exec` inside `sh -c`, so the target workload replaced the intermediate shell as PID 1 and actually received `docker stop`'s `SIGTERM` instead of hanging until `SIGKILL`.

Then I sat down to freeze the `v1.0.0` contract, opened [issue #89](https://github.com/4ster-light/sentinel/issues/89), and audited every module against tools that already exist on Linux. Almost half of Sentinel was reimplementing features owned by better, battle-tested infrastructure:

| Job                             | Tool That Already Owns It | Sentinel v1.0.0 Role                                             |
| ------------------------------- | ------------------------- | ---------------------------------------------------------------- |
| Define project environments     | Nix, devenv, direnv       | Read one explicit env file or `secrets_file` when asked          |
| Boot persistence and readiness  | `systemd`, `launchd`      | Print a user unit and handoff steps with `sentinel unit systemd` |
| Isolation and resource ceilings | Containers, `systemd-run` | Run the command as the calling user on the host                  |
| Historical metrics and alerting | Prometheus and exporters  | Show one-shot CPU, memory, and uptime in `sentinel status`       |
| Remote host management          | SSH, Ansible, Nix deploy  | Out of scope                                                     |

If I had shipped all of `v0.3.4` under a `v1.0.0` SemVer promise, I would have been stuck maintaining a partial container wrapper, a custom web server with control tokens, an unprivileged cgroup manager, and an autoscaler forever, while dragging FastAPI, uvicorn, and Jinja2 into every Fedora RPM and Nix build just to render a status table.

So in [commit `c41a5c1`](https://github.com/4ster-light/sentinel/commit/c41a5c1) (`feat(scope): trim v1 surface and add systemd handoff`), I cut the overlapping surface: **136 files changed, 1,594 insertions, 10,530 deletions**. Runtime dependencies dropped from seven packages down to four. The entire `sentinel_web` package went away, replaced by a zero-port live Rich table (`sentinel dashboard` and its `sentinel dash` alias). `sentinel list` and `sentinel status` became strictly read-only, removing hidden lazy restarts. Removed config keys fail loudly with an error message naming the tool that replaces them.

In place of the old multi-platform startup templates, `src/sentinel_core/systemd.py` implements a clean handoff. Running `sentinel unit systemd api` reads the recorded process from `state.json` and prints a ready-to-save user unit plus the exact `systemctl --user` commands, without touching `~/.config/systemd/user/` behind your back:

```ini
# sentinel-api.service
# Stop the Sentinel-managed instance first:
#   sentinel stop api
# Then load and enable the unit:
#   systemctl --user daemon-reload
#   systemctl --user enable --now sentinel-api.service

[Unit]
Description=Sentinel process: api
After=network.target

[Service]
Type=simple
WorkingDirectory=/srv/app
ExecStart=/bin/sh -c "python app.py"
EnvironmentFile=/srv/app/.env
KillMode=control-group
KillSignal=SIGTERM
TimeoutStopSec=10
StandardOutput=journal
StandardError=journal
Restart=on-failure

[Install]
WantedBy=default.target
```

For uniform groups, `sentinel unit systemd --group web` prints a parameterized `sentinel-web@.service` template alongside a `sentinel-web.target` unit, and refuses mixed groups so you do not get broken templates.

Running a real-world host smoke test right before `v1.0.0` paid for itself immediately on this feature. All 822 automated tests were green with 99.3% line coverage and a 92% mutation score, and an earlier review pass had already caught a missing `[Install]` section on generated group `.target` units.

Then I piped the generated output into `systemd-analyze verify` on a real Linux host, and `systemd` rejected it with a fatal error: `WorkingDirectory= path is not absolute: "/srv/app"`. I had wrapped `WorkingDirectory=` in double quotes, and `systemd` treats quotes on that directive as literal path characters. [PR #111](https://github.com/4ster-light/sentinel/pull/111) ([`943c38e`](https://github.com/4ster-light/sentinel/commit/943c38e)) removed the quotes. Because the unit tests had asserted the exact quoted string my own template emitted, only running `systemd-analyze verify` caught that `systemd` disagreed.

## Testing Beyond Line Coverage: Mutation Testing

By `v1.0.0`, the repository sits at 4,187 lines of Python under `src/` (47 files) and 10,202 lines of tests under `tests/` (64 files), running 822 tests in parallel with `pytest-xdist` (which in my current 14 thread Intel Core Ultra 225U brought down the test execution times from 90+ seconds to below 20 consistently) and hitting **99.30% line coverage** against an 85% hard floor.

![Test run comparison before and after parallelisation](/uploads/sentinel-v1-0-0-a-year-of-building-a-process-orchestrator/Captura%20de%20pantalla_20261125_213627.png)
*Test suite runtime before and after enabling `pytest-xdist` across 14 threads (92.25 s down to 16.78 s).*

Line coverage only tells you a line ran during `pytest`; it says nothing about whether an assertion checked what that line computed. Right after the scope trim brought coverage to 99.13%, I ran `mutmut` (configured with `process_isolation = "forkserver"` because the default fork runner tripped over reaped child processes) across `src/`.

The baseline run generated **2,971 mutants** and killed only **2,445 (82.30%)**, leaving **526 survivors**. More than half of those survivors sat in the newly rewritten `v1.0` modules:

* `sentinel_cli/commands/dashboard.py`: 178 survivors (mostly Rich table formatting options and edge-case display strings)
* `sentinel_core/systemd.py`: 62 survivors (specifier escaping and name sanitization bounds)
* `sentinel_core/config/`: 34 survivors (validation boundaries and removed-key messages)
* `sentinel_core/humanize.py`: 18 survivors (unit boundary conditions)

Writing targeted value-pinning tests in [PR #103](https://github.com/4ster-light/sentinel/pull/103) killed 294 of those survivors and pushed the mutation score to **2,736 / 2,968 killed (92.18%)** with zero timeouts and zero suspicious mutants. `systemd.py`, `unit.py`, `humanize.py`, `config/options.py`, and `cli/main.py` all dropped to zero surviving mutants.

## Packaging, CI/CD, and Release Engineering

Writing features was only part of the year. Turning a repository that works in a local virtual environment into a package people can install and upgrade across four channels took just as much engineering work.

| Channel                               | Target Users                                | What It Required Getting Right                                                                                                                     |
| ------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PyPI (`sentinel-pm`)**              | Linux and macOS users on Python 3.14+       | Trusted OIDC publishing via TestPyPI first, `sentinel-pm` package name vs `sentinel` binary name, PEP 440 pre-release opt-in for RCs               |
| **Nix Flakes**                        | NixOS and declarative Linux/macOS setups    | Sandboxed `buildPythonApplication` builds with `pytestCheckHook`, `nix flake check` CLI smoke tests, deduplicated `nix-systems/default` inputs     |
| **Fedora COPR**                       | Fedora 44, 45, and Rawhide users            | Native `noarch` RPM spec using `%pyproject_buildrequires -r`, automated `mdapi` dependency floor checks, strict RPM version sorting rules          |
| **GitHub Releases and Docs (`mike`)** | Artifact downloads and bilingual EN/ES docs | Automated sdist/wheel uploads, `--prerelease` tagging on RCs, `mkdocs build --strict` in CI, `mike` versioned deploys (`1.0` / `latest` and `dev`) |

Running through 19 tags taught me how often release pipelines fail in boring, hyper-specific ways that never show up during feature development. Four real snags stood out across the year:

1. **GitHub Immutable Releases locking out `v0.2.1`.** Back in May 2026, I accidentally created an immutable release on `v0.2.1`, deleted the release and tag to fix it, and hit `GH013` because GitHub permanently blacklists tag names from deleted immutable releases with no override. I wrote [a full breakdown of that incident](/en/posts/github-immutable-tags) right after it happened, and `git tag` in Sentinel still carries `v0.2.1+fix` as a permanent scar.
2. **Fedora COPR `%check` against distro packages.** When COPR builds an RPM with `%pyproject_buildrequires -r`, every runtime and test dependency comes from Fedora's repositories rather than PyPI. During `v0.3.4`, the COPR build failed in `%check` because `pyproject.toml` listed `starlette.exceptions.StarletteDeprecationWarning` in `filterwarnings`, a class that Fedora's older Starlette package did not define. That led to clearing `addopts` and `filterwarnings` during RPM `%check` and writing `packaging/fedora/check_floors.py`, a pre-release script that queries Fedora's `mdapi` across `fedora-44`, `fedora-45`, and `rawhide` before I tag a release.
3. **Why release candidates skip COPR.** When cutting `v1.0.0rc1` and `v1.0.0rc2`, PyPI handled them gracefully because `pip` and `uv` ignore PEP 440 pre-releases unless you opt in explicitly. Fedora's `dnf` has no pre-release opt-in, and worse, RPM version sorting treats `1.0.0rc1` as *newer* than `1.0.0` (RPM requires a tilde, `1.0.0~rc1`, to sort below final). Pushing an RC to the main COPR repo would have force-upgraded Fedora users to a release candidate and then blocked them from upgrading to final `1.0.0` without an Epoch bump. Keeping COPR strictly for final releases avoided that trap completely.
4. **A Nix sandbox file-redirection race on release day.** [PR #113](https://github.com/4ster-light/sentinel/pull/113) (the `v1.0.0` version bump itself) failed CI inside the Nix build sandbox when `test_secrets_values.py` asserted `out.read_text() == "from-env"` right after `wait_for(lambda: out.exists())`. Under sandbox scheduling, shell redirection (`> token.txt`) created an empty 0-byte file just before `printf` wrote to it, returning `""`. Waiting for `out.stat().st_size > 0` fixed the race, and the `Release` workflow pushed `v1.0.0` across TestPyPI, PyPI, GitHub Releases, GitHub Pages (`mike`), and COPR build `11602025`.

## What I Would Rethink Next

Tagging `v1.0.0` freezes the CLI surface and configuration schema. Looking back at the codebase now, a few architectural trade-offs stand out as things I would reconsider in a future major revision:

* **Polling monitor versus event-driven supervision.** Holding `flock` on `state.json` and polling every five seconds in `RestartMonitor` keeps the implementation small and means `sentinel list` works even when the daemon is stopped. The limitation shows up if you ever want immediate crash notifications or exponential restart backoff without polling disk. A thin local Unix domain socket protocol backed by `state.json` snapshots would handle real-time lifecycle events much better.
* **Python 3.14 floor versus out-of-the-box host compatibility.** Requiring Python 3.14+ gave the codebase clean modern syntax (like PEP 695 generic type parameters on `@serialized` and PEP 758 bare multi-exception clauses), which made maintenance pleasant. The downside is that users on older LTS distributions cannot install `sentinel-pm` into their system Python and have to reach for `uv` or Nix instead. On Fedora 44+, NixOS, and `uv`-managed machines that is painless, while on Debian stable or Ubuntu LTS it adds an extra step.
* **Drawing scope boundaries on day one.** Implementing `cgroups v2`, container wrappers, Prometheus export, SSH remotes, a FastAPI web UI, and autoscaling was a great way to learn how those subsystems work under Linux. Leaving the scope open for eleven months before writing `docs/en/operations/scope.md` meant spending weeks testing and packaging features that pulled against the core use case, only to delete 10,500 lines before `1.0`. Writing that one-page boundary document at `v0.1.0` would have saved months of churn and spared `0.3.x` testers a breaking transition.

## Try Sentinel v1.0.0

Sentinel `v1.0.0` is free software under **GPL-3.0-or-later**. The source code lives on GitHub at [4ster-light/sentinel](https://github.com/4ster-light/sentinel), the full bilingual documentation (English and Spanish) is hosted at [4ster-light.github.io/sentinel](https://4ster-light.github.io/sentinel/), and packages are available on PyPI, Nix, and Fedora COPR:

```bash
# PyPI (recommended with uv)
uv tool install sentinel-pm

# Nix
nix profile add github:4ster-light/sentinel

# Fedora 44, 45, or Rawhide (COPR)
sudo dnf copr enable 4ster-light/sentinel-pm
sudo dnf install sentinel-pm
```

![Sentinel 1.0 documentation site](/uploads/sentinel-v1-0-0-a-year-of-building-a-process-orchestrator/image.png)
*The Sentinel 1.0 documentation site at [4ster-light.github.io/sentinel](https://4ster-light.github.io/sentinel/).*

If you hit an edge case on your Linux distribution or macOS setup, or spot a flaw in how `sentinel unit systemd` renders a unit, open an issue on GitHub and let me know.
