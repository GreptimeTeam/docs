---
keywords: [enterprise, features, solutions, cloud, edge, IoT, observability, LDAP, audit logging]
description: Overview of GreptimeDB Enterprise deployment options and features for security, availability, operations, and workload management.
---

# Enterprise

GreptimeDB Enterprise extends the open-source observability database with features for enterprise deployment, security, availability, operations, and workload management.

Available deployment options and solutions include:

- **Bring Your Own Cloud (BYOC)**: Leverage your own cloud infrastructure to host GreptimeDB, offering extensive customization and flexibility tailored to your business needs. This service includes comprehensive management of your cloud resources and robust security measures to protect your infrastructure.
- **Fully Managed Dedicated Cloud**: GreptimeDB team offers a fully managed, dedicated cloud environment, ensuring peak performance, enhanced security, and exceptional reliability tailored to your enterprise needs.
- **[Edge-Cloud Integrated Solution](https://greptime.com/product/carcloud)**: A comprehensive solution for managing time-series data from edge devices to the cloud, enabling real-time analytics and insights across your entire infrastructure.
- Industry-specific solutions for the Internet of Things (IoT), observability, and more.

## Features

GreptimeDB Enterprise supports all features available in the open-source version,
which you can read about in the [User Guide](/user-guide/overview.md) documentation.
To understand the differences between the open-source and enterprise versions,
please visit our [Pricing Page](https://greptime.com/pricing) or [contact us](https://greptime.com/contactus).

GreptimeDB Enterprise includes the following advanced features,
which are described in detail in the documentation in this section:

- **Database Functional Features**
  - Advanced Prometheus Remote Write and OpenTelemetry OTLP ingestion
  - [Ingestion Rate Limit](./ingestion-rate-limit.md): Configure per-database ingestion rates in rows per second for standalone and distributed deployments.
  - [Triggers](./trigger.md): Periodically evaluate your rules and trigger external
    webhook. Compatible with Prometheus Alertmanager.
  - [Automatic region load balance](./autopilot/region-balancer.md): Auto balance
    datanodes workload by moving regions between them.
  - [Scheduled Compaction](./deployments-administration/scheduled-compaction.md): Periodically submit regular compaction requests for all physical Regions, with HTTP endpoints for manual triggers and job queries.
  - [Read Replica](./read-replicas/overview.md): Read-only datanode instances for heavy query workloads such as
    analytical queries.
  - [Iceberg Metadata](./iceberg.md) (early preview): Expose GreptimeDB tables through an Apache Iceberg REST catalog
    so pyiceberg, Spark, Trino, DuckDB, and other engines can read the data directly from object storage.
- **Management Features**
  - [Greptime Enterprise Management Console](./console-ui.md): An enhanced version of our dashboard UI,
    carries more cluster management and monitoring features.
  - [Built-in User Management](./user.md): Built-in RBAC and fine-grained ACLs
    for data security and isolation.
  - [LDAP Authentication](./deployments-administration/authentication.md): Secure your system with LDAP-based authentication for access management.
  - [Audit Logging](./deployments-administration/monitoring/audit-logging.md): Track and monitor
    user activity with detailed audit logs.
  - [Query Guard](./deployments-administration/query-guard.md): Ban destructive
    operations such as `DROP TABLE`, `DELETE`, and `ALTER TABLE DROP COLUMN` for
    all users and reject cross-catalog access.
  - [Soft-Drop Tables](./soft-drop.md): Protect tables from accidental `DROP TABLE`
    operations and restore them from the recycle bin within the retention period.
- **Advanced Deployment Modes**
  - [Active-Active Failover Disaster Recovery Solution](./deployments-administration/disaster-recovery/overview.md): Ensure uninterrupted service and data protection with advanced disaster recovery solution.
  - [Standalone Leader-Follower Mode](./deployments-administration/standalone-follower.md): Deploy standalone nodes with leader election, automatic promotion, and optional follower reads.

## Release Notes

- [26.05](./release-notes/release-26_05.md)
- [25.11](./release-notes/release-25_11.md)
- [25.05](./release-notes/release-25_05.md)
- [24.11](./release-notes/release-24_11.md)
