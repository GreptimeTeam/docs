---
title: "GreptimeDB 入门概述"
keywords: [快速开始, 安装]
description: 快速开始使用 GreptimeDB
---

import AgentOnboarding from '@site/src/components/AgentOnboarding';

<AnchorAlias id="立即开始" />

# 快速上手

<AgentOnboarding />

立即开始使用 GreptimeDB！

- [在线 Demo](https://live.cloud.greptime.cn/)：无需安装，直接查询一个持续接收 OpenTelemetry Demo 数据的 GreptimeDB 实例。
- [安装](./installation/overview.md)：安装 GreptimeDB 单机模式或分布式集群。
- [快速开始](./quick-start.md)：使用你熟悉的协议或语言快速上手 GreptimeDB。
- 教程：完整的使用案例。
  - [分析 Nginx 访问日志](../tutorials/nginx-access-logs.md)
  - [关联指标、日志和链路追踪定位故障原因](../tutorials/otel-fault-correlation.md)
  - [存储 MQTT 设备读数并降采样](../tutorials/iot-mqtt-downsampling.md)
  - 监控 Kubernetes 的[指标](../tutorials/k8s-metrics-monitor.md)和[事件](../tutorials/k8s-events-monitor.md)
- [样例数据](./sample-data.md)：加载一小时的日志、指标和链路追踪数据，并查找支付失败的原因。
- [用自己的数据评估](./evaluate-with-your-own-data.md)：测量压缩率并运行典型查询，先用样例，再换成自己的日志。
- [For AI Agents](../faq-and-others/vibecoding.md)：通过 MCP Server、Skills 和机器可读文档，让 AI agent 使用 GreptimeDB。
