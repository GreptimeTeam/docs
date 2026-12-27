---
keywords: [备份, 恢复, 导出工具, 导入工具, 数据库备份, 数据恢复, 命令行工具, 使用场景, 最佳实践]
description: 介绍 GreptimeDB 的导出和导入工具，用于数据库备份和恢复，包括命令语法、选项、常见使用场景、最佳实践和故障排除等内容。
---

# GreptimeDB 导出和导入工具

本指南描述了如何使用 GreptimeDB 的导出和导入工具进行数据库备份和恢复。

新建备份请使用 [Export/Import V2](./export-import-v2.md)：快照可以校验，导出和导入中断后可以继续。本页的命令用于维护已有的导出脚本，以及恢复由这些脚本创建的备份。

有关详细的命令行选项和高级配置，请参阅 [数据导出和导入](/reference/command-lines/utilities/data.md)。

## 开始之前

SQL 文件由 CLI 写入，数据文件由 GreptimeDB 服务端读写。请根据部署方式选择备份位置：

- **单机版使用本地文件**：在服务端所在主机上运行 CLI，并将 `--output-dir` 和 `--input-dir` 设为 `storage.copy_root` 下的绝对路径。`storage.copy_root` 默认为 `<data_home>/copy`，服务端会拒绝读写该目录之外的数据文件。详情请参阅[迁移本地 SQL 文件访问](/user-guide/deployments-administration/migrate-local-sql-file-access.md)。
- **集群**：导出到对象存储，所有节点都可以访问。

使用 `--target schema` 时，只有 CLI 读写文件，因此可以使用任意本地目录。

## 导出操作

### 完整数据库备份
将每个数据库分别导出到各自的目录中，包括所有表及其数据。
```bash
# 导出所有数据库备份
greptime cli data export \
    --addr localhost:4000 \
    --output-dir <data_home>/copy/greptimedb
```
输出目录结构：
```
<output-dir>/
└── greptime/
    └── <database>/
        ├── create_database.sql
        ├── create_tables.sql
        ├── copy_from.sql
        └── <数据文件>
```

#### 导出到 S3

导出所有数据库备份到 S3:
```bash
greptime cli data export \
    --addr localhost:4000 \
    --s3 \
    --s3-bucket <YOUR_S3_BUCKET> \
    --s3-access-key-id <YOUR_S3_ACCESS_KEY_ID> \
    --s3-secret-access-key <YOUR_S3_SECRET_ACCESS_KEY> \
    --s3-region <YOUR_S3_REGION> \
    --s3-root <YOUR_S3_ROOT> \
    --s3-endpoint <YOUR_S3_ENDPOINT>
```

恢复方法请参阅[从 S3 导出恢复](#从-s3-导出恢复)。

:::warning
导出的每个 `copy_from.sql` 都包含明文的 S3 access key ID 和 secret access key。请使用仅能访问备份位置的专用凭据，并限制备份的读取权限。

如果不希望将 SQL 文件写入 bucket，可以在导出命令中添加 `--ddl-local-dir <LOCAL_DIR>`。CLI 会将包括 `copy_from.sql` 在内的所有 SQL 文件写入该目录。
:::

### 使用 Basic Authentication 导出
如果 GreptimeDB 实例启用了身份认证，请使用 `--auth-basic` 传入凭据：
```bash
greptime cli data export \
    --addr localhost:4000 \
    --output-dir <data_home>/copy/greptimedb \
    --auth-basic <username>:<password>
```

### 仅导出表结构
仅导出表结构而不包含数据。此操作将 `CREATE TABLE` 语句导出到 SQL 文件中，允许您备份表结构而不包含实际数据。
```bash
# 仅导出表结构
greptime cli data export \
    --addr localhost:4000 \
    --output-dir /tmp/backup/schemas \
    --target schema
```

### 基于时间范围备份
时间范围导出用于归档或迁移某一时段的数据。范围包含起始时间，不包含结束时间。

数据按时间索引筛选。用于灾难恢复时，请执行完整备份：完整备份还包含时间范围之外的迟到数据、更新和删除结果。
```bash
# 导出指定时间范围内的数据
greptime cli data export --addr localhost:4000 \
    --output-dir <data_home>/copy/timerange \
    --start-time "2024-01-01 00:00:00" \
    --end-time "2024-02-01 00:00:00"
```

### 指定数据库备份
```bash
# 导出指定数据库
greptime cli data export \
    --addr localhost:4000 \
    --output-dir <data_home>/copy/greptimedb \
    --database '{my_database_name}'
```

## 导入操作

<AnchorAlias id="完整数据库备份-1" />

### 完整数据库导入
从 `greptime cli data export` 生成的备份目录导入所有数据库。
```bash
# 导入所有数据库
greptime cli data import \
    --addr localhost:4000 \
    --input-dir <data_home>/copy/greptimedb
```

### 使用 Basic Authentication 导入
如果 GreptimeDB 实例启用了身份认证，请使用 `--auth-basic` 传入凭据：
```bash
greptime cli data import \
    --addr localhost:4000 \
    --input-dir <data_home>/copy/greptimedb \
    --auth-basic <username>:<password>
```

### 仅导入表结构
仅导入表结构而不包含数据。此操作将 `CREATE TABLE` 语句从 SQL 文件中导入，允许您恢复表结构而不包含实际数据。
```bash
# 仅导入表结构
greptime cli data import \
    --addr localhost:4000 \
    --input-dir /tmp/backup/schemas \
    --target schema
```

<AnchorAlias id="指定数据库备份-1" />

### 指定数据库导入
```bash
# 导入指定数据库
greptime cli data import \
    --addr localhost:4000 \
    --input-dir <data_home>/copy/greptimedb \
    --database '{my_database_name}'
```

### 从 S3 导出恢复

`greptime cli data import` 从本地目录读取 SQL 文件。恢复 S3 上的备份时，先用 CLI 导入表结构，再由服务端从 S3 加载数据文件：

1. 下载 SQL 文件。如果导出时使用了 `--ddl-local-dir`，跳过这一步，并在后续步骤中使用该目录。

   ```bash
   aws s3 cp --recursive s3://<YOUR_S3_BUCKET>/<YOUR_S3_ROOT>/ ./backup-sql/ \
       --exclude "*" --include "*.sql"
   ```

2. 导入表结构：

   ```bash
   greptime cli data import \
       --addr localhost:4000 \
       --input-dir ./backup-sql \
       --target schema
   ```

3. 逐个数据库加载数据文件。`copy_from.sql` 的第一行是一条被注释的 `COPY DATABASE ... FROM 's3://...'` 语句，包含 S3 路径和凭据。去掉开头的 `-- `，用 SQL 客户端执行该语句，例如：

   ```bash
   sed -n '1s/^-- //p' ./backup-sql/greptime/<database>/copy_from.sql \
       | mysql -h 127.0.0.1 -P 4002
   ```

   如果备份已移动或凭据已轮换，请先更新语句中的路径和 `CONNECTION` 选项再执行。

4. 查询恢复后的表，确认数据完整，然后删除下载的 SQL 文件，因为其中包含凭据。

## 最佳实践

1. **并行度配置**
   - 根据可用系统资源调整 `--export-jobs`/`--import-jobs`
   - 从较低的值开始，逐步增加
   - 在操作期间监控系统性能

2. **备份策略**
   - 定期执行完整备份，用于灾难恢复
   - 使用时间范围归档或迁移某一时段的数据

3. **错误处理**
   - 检查命令输出中的 `Success N/M jobs`。部分任务失败时退出码仍为 `0`，只有 `N` 等于 `M` 才表示备份或恢复已完成
   - 保留日志以便故障排除

## 性能提示

1. **导出性能**
   - 对大型数据集使用时间范围
   - 根据 CPU/内存调整并行任务数量
   - 考虑网络带宽限制

2. **导入性能**
   - 监控数据库资源

## 故障排除

### 常见问题

1. **连接错误**
   - 验证服务器地址和端口
   - 检查网络连接
   - 确保身份验证凭据正确

2. **权限问题**
   - 验证输出/输入目录的读写权限
   - 使用本地文件时，确认目录位于 `storage.copy_root` 之下

3. **资源限制**
   - 减少并行任务数
   - 确保足够的磁盘空间
   - 在操作期间监控系统资源
