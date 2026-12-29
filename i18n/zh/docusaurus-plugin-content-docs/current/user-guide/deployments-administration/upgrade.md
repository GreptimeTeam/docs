---
keywords: [GreptimeDB 升级, 版本升级示例]
description: 介绍如何将 GreptimeDB 升级到最新版本，包括一些不兼容的变更和升级具体步骤。
---

# 版本升级

## 概览

本指南提供 GreptimeDB 的升级说明，包括每个版本的兼容性信息和破坏性变更。升级前，请确保查看与你的升级路径相关的破坏性变更。

升级时，请查看当前版本之后、直到目标版本为止的各版本变更。查看中间版本的变更
不代表必须逐个安装这些版本；实际升级步骤请遵循下方支持的升级路径。

升级命令、组件顺序、验证和回滚方法，请参见[升级步骤](/user-guide/deployments-administration/upgrade-procedure.md)。

完整的版本历史和功能新增，请参见[发行说明](/release-notes/)。

<AnchorAlias id="从-v13-试用-v14" />

## 升级到 v1.4 的路径

v1.3 可以直接升级到 v1.4。从 v1.2 或更早版本升级时，请先查看[升级到 v1.3 的路径](#升级到-v13-的路径)。详见[升级到 v1.4](/user-guide/deployments-administration/upgrade/v1-4.md#升级到-v14-的路径)。

<AnchorAlias id="从-v12-到-v13" />

<AnchorAlias id="从-v11-或更早版本到-v13" />

## 升级到 v1.3 的路径

v1.2 可以直接升级到 v1.3。从 v1.1 或更早版本升级时，请先查看[升级到 v1.2 的路径](#升级到-v12-的路径)。详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#升级到-v13-的路径)。

<AnchorAlias id="从-v10-或-v11-到-v12" />

<AnchorAlias id="从-v017-或更早版本到-v12" />

## 升级到 v1.2 的路径

v1.0 和 v1.1 可以直接升级到 v1.2。从 v0.17 或更早版本升级时，请先查看[升级到 v1.0 的路径](#升级到-v10-的路径)。详见[升级到 v1.1 或 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#升级到-v12-的路径)。

<AnchorAlias id="从-v016-到-v10" />

<AnchorAlias id="从-v017-到-v10" />

<AnchorAlias id="从更早版本升级" />

## 升级到 v1.0 的路径

v0.16 和 v0.17 可以直接升级到 v1.0。更早的版本须先升级到 v0.16。详见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#升级到-v10-的路径)。

## 各版本的破坏性变更

<AnchorAlias id="v140-beta1-之后的未发布变更" />

<AnchorAlias id="v140-beta2-之后的未发布变更" />

### v1.4.0-beta.3 之后的未发布变更

这些变更不包含在 beta.3 中，详见 [v1.4.0-beta.3 之后的未发布变更](/user-guide/deployments-administration/upgrade/v1-4.md#v140-beta3-之后的未发布变更)。

### 升级到 v1.4.0-beta.3

请查看 [beta.3 兼容性变更](/user-guide/deployments-administration/upgrade/v1-4.md#升级到-v140-beta3)，包括默认分区、协议变更、重试和空标签。

<AnchorAlias id="指标-exemplar-存储" />

<AnchorAlias id="从-v140-beta1-升级" />

### 从 v1.4 预发布版升级

如果使用过 v1.4 预发布版，请查看[预发布版升级说明](/user-guide/deployments-administration/upgrade/v1-4.md#从-v14-预发布版升级)，包括 Narthex 和 exemplar 的兼容性。

<AnchorAlias id="尚未发布的-nightly-变更" />

### 从 v1.3 升级到 v1.4

以下变更详见[升级到 v1.4](/user-guide/deployments-administration/upgrade/v1-4.md#从-v13-升级到-v14)：

- <AnchorAlias id="迁移流式-flow" />[迁移流式 Flow](/user-guide/deployments-administration/upgrade/v1-4.md#迁移流式-flow)
- <AnchorAlias id="检查分区规则和稀疏主键" />[检查分区规则和稀疏主键](/user-guide/deployments-administration/upgrade/v1-4.md#检查分区规则和稀疏主键)
- <AnchorAlias id="更新客户端和探针" />[Metasrv Admin API 和探针](/user-guide/deployments-administration/upgrade/v1-4.md#metasrv-admin-api-和探针)
- [查询和客户端协议](/user-guide/deployments-administration/upgrade/v1-4.md#查询和客户端协议)
- [Prometheus 和 OpenTelemetry 指标](/user-guide/deployments-administration/upgrade/v1-4.md#prometheus-和-opentelemetry-指标)
- [写入](/user-guide/deployments-administration/upgrade/v1-4.md#写入)
- <AnchorAlias id="检查启动条件和内存预算" />[配置和启动](/user-guide/deployments-administration/upgrade/v1-4.md#配置和启动)
- [内存和 Compaction](/user-guide/deployments-administration/upgrade/v1-4.md#内存和-compaction)

### 升级到 v1.3.2

以下变更详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#升级到-v132)：

- <AnchorAlias id="检查客户端和导入任务" />[检查客户端和导入任务](/user-guide/deployments-administration/upgrade/v1-3.md#检查客户端和导入任务)
- <AnchorAlias id="检查已有数据和集群版本" />[检查已有数据和集群版本](/user-guide/deployments-administration/upgrade/v1-3.md#检查已有数据和集群版本)

### 升级到 v1.3.1

以下变更详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#升级到-v131)：

- <AnchorAlias id="otlp-日志表" />[OTLP 日志表](/user-guide/deployments-administration/upgrade/v1-3.md#otlp-日志表)
- <AnchorAlias id="prometheus-remote-read" />[Prometheus Remote Read](/user-guide/deployments-administration/upgrade/v1-3.md#prometheus-remote-read)
- <AnchorAlias id="数据库选择和管理权限" />[数据库选择和管理权限](/user-guide/deployments-administration/upgrade/v1-3.md#数据库选择和管理权限)
- <AnchorAlias id="json-日志解析" />[JSON 日志解析](/user-guide/deployments-administration/upgrade/v1-3.md#json-日志解析)
- <AnchorAlias id="分布式部署和写入重试" />[分布式部署和写入重试](/user-guide/deployments-administration/upgrade/v1-3.md#分布式部署和写入重试)
- <AnchorAlias id="手动配置的-sparse-主键" />[手动配置的 sparse 主键](/user-guide/deployments-administration/upgrade/v1-3.md#手动配置的-sparse-主键)
- <AnchorAlias id="凭据脱敏" />[凭据脱敏](/user-guide/deployments-administration/upgrade/v1-3.md#凭据脱敏)

### 从 v1.2 升级到 v1.3

以下变更详见[升级到 v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#从-v12-升级到-v13)：

- <AnchorAlias id="集群升级和回滚顺序" />[集群升级和回滚顺序](/user-guide/deployments-administration/upgrade/v1-3.md#集群升级和回滚顺序)
- <AnchorAlias id="查询和客户端兼容性" />[查询和客户端兼容性](/user-guide/deployments-administration/upgrade/v1-3.md#查询和客户端兼容性)
- <AnchorAlias id="prometheus-http-api-样本字符串" />[Prometheus HTTP API 样本字符串](/user-guide/deployments-administration/upgrade/v1-3.md#prometheus-http-api-样本字符串)
- <AnchorAlias id="otlp-增量指标和保留的-temporality-标签" />[OTLP 增量指标和保留的 temporality 标签](/user-guide/deployments-administration/upgrade/v1-3.md#otlp-增量指标和保留的-temporality-标签)
- <AnchorAlias id="分区列的类型变更" />[分区列的类型变更](/user-guide/deployments-administration/upgrade/v1-3.md#分区列的类型变更)
- <AnchorAlias id="写入请求和-json2" />[写入请求和 JSON2](/user-guide/deployments-administration/upgrade/v1-3.md#写入请求和-json2)
- <AnchorAlias id="flow-镜像写入限制" />[Flow 镜像写入限制](/user-guide/deployments-administration/upgrade/v1-3.md#flow-镜像写入限制)
- <AnchorAlias id="配置和索引" />[配置和索引](/user-guide/deployments-administration/upgrade/v1-3.md#配置和索引)
- <AnchorAlias id="uddsketch-状态兼容性" />[UDDSketch 状态兼容性](/user-guide/deployments-administration/upgrade/v1-3.md#uddsketch-状态兼容性)
- <AnchorAlias id="vrl-默认禁用主机访问" />[VRL 默认禁用主机访问](/user-guide/deployments-administration/upgrade/v1-3.md#vrl-默认禁用主机访问)
- <AnchorAlias id="扫描内存计量变更" />[扫描内存计量变更](/user-guide/deployments-administration/upgrade/v1-3.md#扫描内存计量变更)

### 从 v1.0 或 v1.1 升级到 v1.2

以下变更详见[升级到 v1.1 或 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#从-v10-或-v11-升级到-v12)：

- <AnchorAlias id="移除-promql-holt_winters" />[移除 PromQL `holt_winters`](/user-guide/deployments-administration/upgrade/v1-2.md#移除-promql-holt_winters)
- <AnchorAlias id="拒绝-fillfill_left-和-fill_right-promql-修饰符" />[拒绝 `fill`、`fill_left` 和 `fill_right` PromQL 修饰符](/user-guide/deployments-administration/upgrade/v1-2.md#拒绝-fillfill_left-和-fill_right-promql-修饰符)
- <AnchorAlias id="pipeline-整数缩窄现在遵循-on_failure" />[Pipeline 整数缩窄现在遵循 `on_failure`](/user-guide/deployments-administration/upgrade/v1-2.md#pipeline-整数缩窄现在遵循-on_failure)
- <AnchorAlias id="本地-sql-文件访问现在受沙箱限制" />[本地 SQL 文件访问现在受沙箱限制](/user-guide/deployments-administration/upgrade/v1-2.md#本地-sql-文件访问现在受沙箱限制)
- <AnchorAlias id="移除-sparse_primary_key_encoding-配置" />[移除 `sparse_primary_key_encoding` 配置](/user-guide/deployments-administration/upgrade/v1-2.md#移除-sparse_primary_key_encoding-配置)

### 从 v1.0.x 升级到 v1.1.4

以下变更详见[升级到 v1.1 或 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#从-v10x-升级到-v114)：

- <AnchorAlias id="oss-凭证优先级" />[OSS 凭证优先级](/user-guide/deployments-administration/upgrade/v1-2.md#oss-凭证优先级)

### 从 v0.17 升级到 v1.0

以下变更详见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#从-v017-升级到-v10)：

- <AnchorAlias id="移除-jaeger-http-header" />[移除 Jaeger HTTP Header](/user-guide/deployments-administration/upgrade/v1-0.md#移除-jaeger-http-header)
- <AnchorAlias id="metric-engine-默认启用稀疏主键编码" />[Metric Engine 默认启用稀疏主键编码](/user-guide/deployments-administration/upgrade/v1-0.md#metric-engine-默认启用稀疏主键编码)
- <AnchorAlias id="greptime_identity-pipeline-json-行为变更" />[`greptime_identity` Pipeline JSON 行为变更](/user-guide/deployments-administration/upgrade/v1-0.md#greptime_identity-pipeline-json-行为变更)
- <AnchorAlias id="metric-engine-tsid-生成算法变更" />[Metric Engine TSID 生成算法变更](/user-guide/deployments-administration/upgrade/v1-0.md#metric-engine-tsid-生成算法变更)

### 从 v0.16 升级到 v1.0

v1.0 和 v0.17.0 的变更都需要检查，见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#从-v016-升级到-v10)。

### v0.17.0 破坏性变更

以下变更详见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#v0170-破坏性变更)：

- <AnchorAlias id="有序集聚合函数" />[有序集聚合函数](/user-guide/deployments-administration/upgrade/v1-0.md#有序集聚合函数)
- <AnchorAlias id="mysql-协议注释样式" />[MySQL 协议注释样式](/user-guide/deployments-administration/upgrade/v1-0.md#mysql-协议注释样式)

<AnchorAlias id="v100-beta3" />

<AnchorAlias id="缓存配置改进" />

<AnchorAlias id="v100-beta2" />

<AnchorAlias id="改进的数据库兼容性" />

## v1.0 的其他变更（非破坏性）

v1.0 beta 版本中的缓存选项和兼容性变更，见[升级到 v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#v10-的其他变更非破坏性)。

## 将升级对业务带来的影响最小化

在升级 GreptimeDB 之前，请全面备份数据以防止潜在的数据丢失。此备份作为升级过程中出现任何问题时的安全保障。

### 最佳实践

#### 滚动升级

在 Kubernetes 上采用[滚动升级](https://kubernetes.io/docs/tutorials/kubernetes-basics/update/update-intro/)策略逐步更替 GreptimeDB 实例。该方案通过新旧实例渐进式替换，在确保服务持续可用的前提下实现零停机升级。

#### 自动重试

建议在客户端配置具备指数退避特性的自动重试策略，可有效规避升级过程中的瞬时服务不可用问题。

#### 暂停写操作

对于允许短暂维护的业务场景，可在升级窗口期暂时停止写入操作，此方案能最大限度保障数据一致性。

#### 双写

实施新旧版本双写机制，待新版本验证通过后逐步切换流量。该方案既能确保数据一致性校验，又可实现读流量灰度迁移。

## 升级检查清单

在升级到目标版本之前，请完成以下检查清单：

<AnchorAlias id="配置更新" />

<AnchorAlias id="代码更新" />

<AnchorAlias id="metric-engine-用户的特别考虑" />

### 升级前

- [ ] 查看与你的升级路径相关的所有破坏性变更
- [ ] **备份所有数据和配置**
- [ ] 完成升级路径上各版本的检查清单：[v1.0](/user-guide/deployments-administration/upgrade/v1-0.md#检查清单)、[v1.1 和 v1.2](/user-guide/deployments-administration/upgrade/v1-2.md#检查清单)、[v1.3](/user-guide/deployments-administration/upgrade/v1-3.md#检查清单)、[v1.4](/user-guide/deployments-administration/upgrade/v1-4.md#检查清单)

### 测试与部署

- [ ] 在非生产环境中测试升级
- [ ] 验证查询结果
- [ ] 规划滚动升级或维护窗口
- [ ] 准备回滚计划以防出现问题
- [ ] 升级后监控系统行为
