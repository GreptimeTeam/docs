---
keywords: [key logs, error logs, operational logs, GreptimeDB logs]
description: Understand GreptimeDB's operational status and troubleshoot errors through key logs.
---

# Key Logs

During operation, GreptimeDB outputs key operations and unexpected error information to logs.
You can use these logs to understand GreptimeDB's operational status and troubleshoot errors.

## GreptimeDB Operational Logs

Refer to the [important logs](/user-guide/deployments-administration/monitoring/key-logs.md) outlined in the GreptimeDB OSS documentation for recommended monitoring practices.

## License Expiration Logs

For the Enterprise Edition of GreptimeDB,
monitor the license expiration log.
After the license expires, Metasrv logs the following warning every minute until the grace period ends.
[Renew the license](/enterprise/deployments-administration/deploy-on-kubernetes/installation.md#renew-the-license) before then, because Metasrv exits when the grace period ends:

```bash
License is expired at xxx, please contact your GreptimeDB vendor to renew it
```

