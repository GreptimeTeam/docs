---
name: greptimedb-deadlock-diagnosis
description: Diagnose suspected GreptimeDB deadlocks when requests, region workers, or procedures stop making progress. Trace thread and Tokio task waits using the symbols in the running image, even without source code or a task dump.
---

# Diagnose a GreptimeDB deadlock

**Usage** `/greptimedb-deadlock-diagnosis [symptoms, instance, time window]`

## Step 1. Locate the stall

Compare logs and metrics with a healthy instance. Find the last completed
step for one request, region, or procedure. For a stalled write, check whether
the datanode received it, the region worker dequeued it, and the WAL replied.

## Step 2. Capture stacks

If a task dump shows the wait, go to Step 5. Otherwise, capture thread
stacks. If GDB is missing, add a debug container to the original pod only
with authorization.

```sh
kubectl -n "$NS" debug -it "$POD" --target="$APP" \
  --image="$DEBUG_IMAGE" --profile=general -- sh
```

Confirm the GreptimeDB PID with `ps -eo pid,comm,lstart`. GDB pauses the
process. Attach only if authorized and the pause fits within heartbeat,
lease, and probe deadlines.

```sh
DEBUGINFOD_URLS= gdb -q -nx -batch -iex 'set auto-load off' \
  -iex "set sysroot /proc/$PID/root" -ex "file /proc/$PID/exe" \
  -ex "attach $PID" -ex 'thread apply all bt 32' -ex detach
```

Check that GDB detached and heartbeats and probes are healthy. Let the
process run for a few seconds before taking another sample.

## Step 3. Classify the wait

Compare stacks and CPU by Linux TID. A region worker can run on different
threads between polls.

- High CPU in the same frames suggests a busy loop, retries, or heavy work.
- For blocking I/O, check the peer, timeouts, and available runtime workers.
- For `futex` or `lock_slow`, check the calling frames. If a thread waits
  on a lock, identify the lock and go to Step 5.
- If work backs up while workers park, continue with Step 4. Thread stacks
  omit the await chain of a future that returned `Pending`.

## Step 4. Recover Tokio tasks from memory

Check authorization, disk space, and the longer pause before taking a core.
In Step 2, replace `thread apply all bt 32` with `generate-core-file /secure/path/core`.
Retrieve the core, `/proc/$PID/maps`, and `/proc/$PID/exe` before exiting
the debug container.

If the process must keep running, limit authorized reads of `/proc/$PID/mem`
to known addresses. Separate reads can capture different states.

Walk `OwnedTasks` if accessible. Otherwise, use the image's executable
(`$EXE`) and core (`$CORE`) to find task vtables through `poll` symbols.

```sh
nm -anC "$EXE" | grep -F 'tokio::runtime::task::raw::poll'
readelf -lW "$EXE"
gdb -nx -iex 'set auto-load off' "$EXE" "$CORE"
```

1. For PIE, match the first page of a `PT_LOAD` segment to its mapping by
   file offset. Add `mapping start - page-aligned p_vaddr` to each `nm`
   address. Verify the resulting `$poll` with `info symbol $poll`.
2. Get the byte offsets of `Header.vtable` (`H`) and `Vtable.poll` (`P`)
   from `ptype /o` or disassembly. Look for a load from `[header + H]`
   followed by a call through `[vt + P]`. Stop if either offset is unknown.
3. Search relocated tables in sections such as `.data.rel.ro` for `$poll`.
   Check the `schedule` and `dealloc` slots of each candidate vtable. Search
   heap and anonymous mappings for each verified vtable address.

On 64-bit Linux, use each `find` result in turn as `$poll_hit` or `$vt_hit`.
Missing core pages make a negative search inconclusive.

```gdb
find /g $ro_begin, $ro_end-1, $poll
set $vt = $poll_hit - $P
x/8gx $vt
find /g $heap_begin, $heap_end-1, $vt
set $hdr = $vt_hit - $H
x/4gx $hdr
```

Cross-check headers against task lists, queues, join handles, or wakers.
Verify this build's state masks and reference count encoding. Exclude
`COMPLETE` tasks. Group the rest by root future and flags (`RUNNING`,
`NOTIFIED`, `JOIN_INTEREST`). Leave unverified fields unknown. A root future
symbol alone cannot identify the suspended await point.

## Step 5. Find the waiter and the holder

Follow pointers from a frame or suspended future. Use a region ID to narrow
the search, then verify the resource address on both sides.

- For an ordinary glibc mutex, match `__owner` to an LWP. For Rust locks,
  look for a live guard or logs showing who still holds the lock.
- For a Tokio lock or semaphore, inspect permits and the wait queue. Follow
  a waker's data pointer to a task header only after verifying Tokio's
  native waker vtable. This identifies a waiter. Find the holder separately
  through a guard or permit pointing to the same resource.
- For a full channel, follow the receiver. For a `JoinHandle`, follow the
  task that must finish.

## Step 6. Verify the cycle

Trace `task → resource → holder → next wait`. Cite evidence for each edge.
Confirm a deadlock only when the cycle closes and no timeout, cancellation,
or other participant can break it.

For `select!`, `FuturesUnordered`, or `buffer_unordered`, check for a
futurelock. Verify that a child still holds the lock its parent awaits and
that only the blocked parent can poll the child again.

Report the scope, wait chain, and conclusion in the user's language. For
any missing edge, name the evidence needed. After recovery, repeat Step 1.
