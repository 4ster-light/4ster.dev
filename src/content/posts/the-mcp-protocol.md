---
title: 'The MCP Protocol: How Authentication Flaws Break AI Agent Security'
description: Optional security is equivalent to no security
date: 2026-05-06
lang: en
translationKey: the-mcp-protocol
tags:
  - systems
  - engineering
  - cybersecurity
  - ai
  - mcp
sources:
  - title: Introducing the Model Context Protocol
    url: https://www.anthropic.com/news/model-context-protocol
    publisher: Anthropic
  - title: Anthropic Releases Model Context Protocol for Connecting AI Systems to Data
    url: https://www.infoq.com/news/2024/12/anthropic-model-context-protocol/
    publisher: InfoQ
  - title: A Practical Guide for Secure MCP Server Development
    url: https://genai.owasp.org/resource/a-practical-guide-for-secure-mcp-server-development/
    publisher: OWASP GenAI Security Project
  - title: MCP Security Cheat Sheet
    url: https://cheatsheetseries.owasp.org/cheatsheets/MCP_Security_Cheat_Sheet.html
    publisher: OWASP Cheat Sheet Series
  - title: MCP Security Risks and Mitigations
    url: https://socprime.com/blog/mcp-security-risks-and-mitigations/
    publisher: SOC Prime
is-preview: false
---
![Anthropic's Model Context Protocol announcement artwork](/uploads/the-mcp-protocol/hero.png)

*Artwork from [Anthropic's Model Context Protocol announcement](https://www.anthropic.com/news/model-context-protocol)*

The **Model Context Protocol**, or **MCP**, became popular for a simple reason: it offers a standard way to connect AI systems to external tools, data stores, and development environments instead of forcing every team to build custom integrations from scratch. **Anthropic** introduced MCP as an open standard meant to replace fragmented point-to-point integrations with a single protocol, which is exactly the kind of idea the agent ecosystem needed [1](#source-1).

That vision is real. MCP makes it easier to expose capabilities through servers, connect them through clients, and move useful context between systems in a more uniform way than the ad hoc patterns many teams were using before. For developers, that can translate into faster integration work, less duplicated glue code, and a cleaner path to building multi-tool or multi-agent workflows.

But the security story is more complicated than the early hype suggested. MCP is not “completely unauthenticated” in its current form, because the current authorization specification for HTTP transports requires OAuth 2.1 support, PKCE for all clients, HTTPS for authorization endpoints, and token validation on the server side. The real problem is that these protections do not automatically make an MCP deployment safe, and the specification still leaves too much room for insecure implementations.

## Why the risk is easy to underestimate

The first issue is structural: **authorization is optional at the protocol level**. The specification says authorization is optional for MCP implementations, and it also says *STDIO-based* implementations should not use the HTTP authorization flow at all and should instead retrieve credentials from the environment.

![Diagram of a model calling tools on an MCP server through an MCP client's context window](/uploads/the-mcp-protocol/code-execution-with-mcp.png)

*How a model, MCP client, and MCP server exchange tool definitions and calls (via Anthropic)*

That flexibility is practical, but it also means two MCP deployments can both claim to “support MCP” while operating with very different security guarantees. In other words, interoperability arrives faster than a consistent security baseline, which is a dangerous tradeoff when teams start using MCP in enterprise or high-trust environments [2](#source-2).

The second issue is scope. The authorization document is focused on transport-level authorization between clients and servers, including token handling, discovery, and OAuth flows. What it does not define as a mandatory baseline is end-to-end cryptographic provenance for every context object, every tool result, and every delegation hop in a chained workflow.

That distinction matters. In a modern agent system, the hard question is not only “did this client authenticate to this server,” but also “who originated this instruction, what permissions did they actually have, and was anything altered across the chain before the action executed.” That is exactly the kind of ambiguity attackers exploit when systems become more autonomous.

## Where implementations tend to fail

Bearer tokens are an obvious weak point if teams are careless. The MCP spec requires authorisation headers on every HTTP request and requires servers to reject invalid or expired tokens, but it only says servers ***should*** enforce token expiration and rotation rather than making those controls universal requirements. In practice, that means weak token hygiene, over-broad scopes, or poor storage decisions can still turn a valid implementation into an unsafe one.

Discovery and client registration add another layer of operational risk. MCP strongly recommends authorisation server metadata discovery and dynamic client registration, but both depend on what the server implements, and when registration is not supported the client may need a hard-coded client ID or a manual user-provided configuration flow. Every manual path in an authentication system increases the chance of misconfiguration, insecure defaults, or credentials living longer than they should.

This is one reason **[OWASP](https://genai.owasp.org/resource/a-practical-guide-for-secure-mcp-server-development/)** [3](#source-3) and other security practitioners now treat MCP servers as a serious security boundary rather than just a convenience layer. OWASP’s guidance for secure MCP server development emphasizes strong authentication and authorization, strict validation, session isolation, and hardened deployment, which is a strong signal that safe MCP usage depends as much on surrounding controls as on the protocol itself [4](#source-4).

Recent security guidance aimed at MCP deployments makes the same point from another angle. Practical mitigation advice now centers on least-privilege access, safe token handling, protection against session hijacking and token passthrough, tool allowlists, input and output validation, isolation for local servers, and centralized logging that connects prompts to downstream actions [5](#source-5). If a protocol were easy to deploy safely by default, that list would be shorter.

## A more accurate critique of MCP

The most defensible criticism of MCP is not that it is useless or inherently beyond repair, it has repeatedly proven otherwise, widely adopted. It is that MCP is still too easy to deploy in ways that look standardized but fail under real security pressure. The protocol gives teams a common integration surface, but it does not yet guarantee a common trust model.

That gap becomes more important as organizations move from toy demos to production systems. Once an MCP server can reach internal files, ticketing systems, source code, cloud consoles, or business applications, the MCP layer stops being “just integration plumbing” and starts acting like an identity, authorization, and policy enforcement surface. At that point, optional security controls are not a minor design choice; they are a liability [1](#source-1).

This is also why the phrase “secure connection” can mislead readers if it is taken too literally. Anthropic describes MCP as a way to build secure, two-way connections between data sources and AI-powered tools [1](#source-1), but the specification itself shows that real security still depends on transport choice, token lifecycle discipline, registration flow design, and deployment hardening. A secure protocol on paper is not the same thing as a securely operated agent system.

## What a safer path looks like

A stronger MCP deployment starts with making the secure path the default path. For HTTP transports, that means enforcing OAuth 2.1 correctly, requiring PKCE, using HTTPS everywhere, validating tokens rigorously, limiting token lifetime, and rotating credentials aggressively. **It also means treating every MCP server as a privileged gateway rather than a thin wrapper around tools**.

For local and desktop-heavy use cases, the bar should be even higher. If credentials come from the environment for STDIO-based servers, then isolation, sandboxing, permission scoping, and auditability become essential because the host runtime becomes part of the trust boundary.
