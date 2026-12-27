---
keywords: [disaster recovery, GreptimeDB, cross-region deployment, single cluster, high availability, metadata distribution, data distribution]
description: Explains the disaster recovery (DR) solution based on cross-region deployment in a single GreptimeDB cluster, detailing various configurations for metadata and data distribution across regions to achieve high availability and reliability.
---

# DR Solution Based on Cross-Region Deployment in a Single Cluster

## How disaster recovery works in GreptimeDB
A GreptimeDB cluster can span several data centers and regions, and keep serving when one of them fails. This page describes four layouts, from the loss of one data center to the loss of a whole region.

GreptimeDB resource management involves the concept of Availability Zones (AZs). An AZ is a logical unit of disaster recovery.
It can be a Data Center (DC), a compartment of a DC. This depends on your specific DC conditions and deployment design.

In the cross region disaster recovery solutions, a GreptimeDB region is a city. When two DC are in the same region and one DC becomes unavailable, the other DC can take over the services of the unavailable DC. This is a localization strategy.

The layouts below use two concepts:
1. The remote WAL is the foundation of each DR solution, so every diagram includes it. The default remote WAL is based on Kafka.
2. The table of GreptimeDB: Each table can be divided into multiple partitions according to a certain range, and each partition may be distributed on different datanodes. When writing or querying, the specified node will be called according to the corresponding rules. A table's partitions might look like this:

```
Table name: T1
Table partition count: 4
    T1-1
    T1-2
    T1-3
    T1-4
 
Table name: T2
Table partition count: 3
    T2-1
    T2-2
    T2-3
```

:::note
The latencies listed under each solution are example network round-trip values.
To compare the solutions for your environment, use the round-trip latency between your own AZs, DCs, and regions.
:::

### Metadata across 2 regions, data in the same region

![DR-across-2dc-1region](/DR-across-2dc-1region.svg)

This solution protects against the loss of a DC. The data is in one region (2 DCs), and the metadata spans 2 regions.

DC1 and DC2 handle read and write services. DC3 (located in region2) is a replica used to meet the majority protocol. This architecture is also called the "2-2-1" solution.

Size DC1 and DC2 so that each of them can handle all requests.

Latencies:
- 2ms latency in the same region
- 30ms latency in two regions

Supports High Availability:
- A single AZ is unavailable with the same performance
- A single DC is unavailable with almost the same performance


For DR at the region level, also provide read and write services on DC3, as in the next solution.

### Data across 2 regions

![DR-across-3dc-2region](/DR-across-3dc-2region.svg)

In this solution, the data spans 2 regions, and DCs in both regions provide read and write services.

Size each DC so that it can handle all requests.

Latencies:
- 2ms latency in the same region
- 30ms latency in two regions

Supports High Availability:
- A single AZ is unavailable with the same performance
- A single DC is unavailable with degraded performance

To keep the same performance when a DC fails, use the five-DC and three-region solution below.

### Metadata across 3 regions, data across 2 regions

![DR-across-5dc-2region](/DR-across-5dc-2region.svg)

This solution protects against the loss of a region and keeps the same performance when a DC fails. The data spans 2 regions, and the metadata spans 3 regions.

Region1 and region2 handle read and write services. Region3 is a replica used to meet the majority protocol. This architecture is also called the "2-2-1" solution.

Size region1 and region2 so that each of them can handle all requests.

Latencies:
- 2ms latency in the same region
- 7ms latency in two adjacent regions
- 30ms latency in two distant regions

Supports High Availability:
- A single AZ is unavailable with the same performance
- A single DC is unavailable with the same performance
- A single region(city) is unavailable with slightly degraded performance

To serve reads and writes in all three regions, use the next solution. Its requests also travel between distant regions, so it fits workloads that accept that latency.

### Data across 3 regions

![DR-across-5dc-3region](/DR-across-5dc-3region.svg)

This solution protects against the loss of a region and serves reads and writes in all 3 regions. The data spans the 3 regions.

Size the cluster so that any two regions can handle all requests.

Latencies:
- 2ms latency in the same region
- 7ms latency in two adjacent regions
- 30ms latency in two distant regions

Supports High Availability:
- A single AZ is unavailable with the same performance
- A single DC is unavailable with the same performance
- A single region(city) is unavailable with degraded performance

## Solution Comparison
All four solutions fit medium to large-scale deployments with high availability requirements. Choose one by the failure you need to survive and the latency between your regions.

| Solution | Latencies | High Availability |
| --- | --- | --- |
| Metadata across 2 regions, data in the same region | - 2ms latency in the same region<br/>- 30ms latency in two regions | - A single AZ is unavailable with the same performance<br/>- A single DC is unavailable with almost the same performance |
| Data across 2 regions | - 2ms latency in the same region<br/>- 30ms latency in two regions | - A single AZ is unavailable with the same performance<br/>- A single DC is unavailable with degraded performance |
| Metadata across 3 regions, data across 2 regions | - 2ms latency in the same region<br/>- 7ms latency in two adjacent regions<br/>- 30ms latency in two distant regions | - A single AZ is unavailable with the same performance<br/>- A single DC is unavailable with the same performance<br/>- A single region(city) is unavailable with slightly degraded performance |
| Data across 3 regions | - 2ms latency in the same region<br/>- 7ms latency in two adjacent regions<br/>- 30ms latency in two distant regions | - A single AZ is unavailable with the same performance<br/> - A single DC is unavailable with the same performance<br/>- A single region(city) is unavailable with degraded performance |
