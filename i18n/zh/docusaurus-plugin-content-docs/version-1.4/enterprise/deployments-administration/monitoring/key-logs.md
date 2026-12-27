---
keywords: [关键日志, 错误日志, 运维日志, GreptimeDB 日志]
description: 通过关键日志了解 GreptimeDB 的运行情况，以及排查错误出现的原因。
---

# 运维关键日志

GreptimeDB 在运行过程中，会将一些关键的操作以及预期外的错误信息输出到日志中。
你可以通过这些日志了解 GreptimeDB 的运行情况，以及排查错误出现的原因。

## GreptimeDB 运维日志

请参考 GreptimeDB OSS 文档中的[重要日志](/user-guide/deployments-administration/monitoring/key-logs.md)部分。

## License 过期

请监控企业版许可证的到期日志。
许可证到期后，Metasrv 每分钟输出一条如下警告日志，直到宽限期结束。
宽限期结束后 Metasrv 退出，请在此之前[更新许可证](/enterprise/deployments-administration/deploy-on-kubernetes/installation.md#更新许可证)：

```bash
License is expired at xxx, please contact your GreptimeDB vendor to renew it
```

