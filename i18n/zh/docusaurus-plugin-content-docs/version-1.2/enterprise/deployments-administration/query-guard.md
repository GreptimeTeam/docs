---
keywords: [query guard, 禁止 drop table, 禁止 drop database, 禁止 truncate table, 数据保护, 安全, 配置]
description: 介绍如何在 GreptimeDB 企业版中配置 Query Guard 插件，为所有用户禁止 DROP TABLE、DROP DATABASE 和 TRUNCATE TABLE 操作，并禁止跨 catalog 查询。
---

# Query Guard

Query Guard 是 GreptimeDB 企业版提供的一个插件，在语句执行前拒绝具有潜在危险的操作。它提供以下保护能力：

- **禁止 `DROP TABLE`**：拒绝所有 `DROP TABLE` 语句。
- **禁止 `DROP DATABASE`**：拒绝所有 `DROP DATABASE` 语句。
- **禁止 `TRUNCATE TABLE`**：拒绝所有 `TRUNCATE TABLE` 语句。
- **拒绝 `COPY` 语句**：拒绝所有 `COPY` 语句。
- **禁止跨 catalog 访问**：拒绝引用不同 catalog 下表的查询，以及变更或写入
  其他 catalog 的 gRPC 请求。

<AnchorAlias id="工作原理" />

## 适用范围

禁止规则对**所有用户（包括管理员）**生效。在修改配置并重启 Frontend 之前，任何人
都无法通过已配置的 Frontend 执行被禁止的操作。

限制同时覆盖 MySQL、PostgreSQL、HTTP 和 gRPC 协议。被禁止的 SQL 语句返回
`NotSupported` 错误。

基于 TTL 的数据过期和自动清理**不受**影响。

## 配置

Query Guard 以插件形式提供。要启用并配置它，请在 GreptimeDB 配置文件中添加以下 TOML：

```toml
[[plugins]]
# 为 GreptimeDB 添加 query guard 插件。
[plugins.query_guard]
# 是否启用 query guard 插件，默认为 false。
enable = true
# 对所有用户禁止的操作，默认为空列表。
banned_ops = ["drop_table", "drop_database", "truncate_table"]
```

`banned_ops` 支持 `drop_table`、`drop_database` 和 `truncate_table`。
如果只需禁止其中一部分操作，仅将相应名称加入 `banned_ops` 即可。

原有的 `ban_drop_table`、`ban_drop_database` 和 `ban_truncate_table` 配置项
已不再受支持。使用其中任意配置项都会导致配置解析失败。

该插件在 standalone 模式和分布式模式下均可工作。在分布式模式下，
它在配置了该插件的 Frontend 上生效。

## 注意事项

- **每个 Frontend 都必须携带该配置。** 在多 Frontend 部署中，
  必须在每个 Frontend 的配置文件中添加该插件配置；未配置的 Frontend
  仍会正常执行 `banned_ops` 中列出的操作。
- **操作禁令需要单独配置。** 开启 `query_guard` 会自动拒绝 `COPY` 语句和
  跨 catalog 访问。要禁止受支持的操作，请将它们加入默认为空的 `banned_ops`。
- 修改配置后需要重启 Frontend 才能生效。
