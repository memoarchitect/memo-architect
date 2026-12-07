# ROS 2

`memo_middleware_ros` is an opt-in package inside the MEMO ontology for
software built on ROS 2 (Robot Operating System 2): nodes, messages, topics,
services, actions, quality of service, and containerized deployment. It reuses
the base ontology's deployment relations and container types without adding a
new base relation.

```sysml
public import memo_middleware_ros::*;   // also brings in messaging
```

![ROS 2 in use](../../images/modeling/ext-ros.svg)

1. **Nodes** — a `RosNode` is a `SoftwareComponent` (`:> AADL::Component`),
   recording `nodeNamespace`, `lifecycleManaged`, and `executorModel`. Compose a
   node with `SoftwareProcess` or `SoftwareThread` to choose its AADL runtime
   category and timing properties (`Period`, `Deadline`, `Execution_Time`).
2. **Directional ports** — `RosPublisher` is an `out` port and `RosSubscriber`
   an `in` port. Each names the `topic` it uses, its delivery semantics, and an
   offered or requested **QoS profile** (`RosQosProfile`: durability, deadline,
   liveliness, history depth).
3. **Topics are items** — a message type is an item definition
   (`RosMessage`); a named topic such as `/scan` is an item usage of it. The
   flow on a connector says which topic travels.
4. **Interfaces** — `RosTopicInterface` connects a publisher to a subscriber;
   `RosServiceInterface` connects a `RosServiceClient` to a `RosServiceServer`;
   `RosActionInterface` connects action client and server, with goal, feedback,
   result and cancel items and an action execution state machine.
5. **Deployment** — `RosContainerImage` and `RosContainerRuntime` specialize core
   `ContainerImage` and `ContainerRuntime` (with `OperatingSystem`,
   `OperatingSystemKernel`, and `Container`), so `BuildsInto`, `DeploysTo` and
   `DeployedOn` work unchanged.

## Kinds

| Kind | Specializes | Use it for |
|---|---|---|
| `RosNode` | `SoftwareComponent` | A ROS 2 node. |
| `RosMessage` | `MessagingMessage` | A message type; topics are its usages. |
| `RosPublisher`, `RosSubscriber` | `MessagingPublisher`, `MessagingSubscriber` | Topic endpoints, with QoS. |
| `RosTopicInterface` | `MessagingTopicInterface` | A publisher–subscriber connection. |
| `RosServiceClient`, `RosServiceServer`, `RosServiceInterface` | software ports / interface | Request–response services. |
| `RosActionClient`, `RosActionServer`, `RosActionInterface` | software ports / interface | Long-running actions with feedback. |
| `RosActionExecution` and its states | state definitions | The action lifecycle. |
| `RosQosProfile`, `RosDurabilityKind` | attribute / enum | QoS settings compared between ends. |
| `RosContainerImage`, `RosContainerRuntime` | `ContainerImage`, `ContainerRuntime` | ROS-specific container deployment. |

## Example

```sysml
part nodeLidar : RosNode, SoftwareThread {
    attribute :>> nodeNamespace = "/robot/perception";
    attribute :>> Period = 50 [milli*s];
    out port scanPublisher : RosPublisher {
        ref :>> topic = topicScan;
        attribute :>> deliverySemantics = MessagingDeliveryKind::atMostOnce;
        attribute :>> offeredQos {
            attribute :>> durability = RosDurabilityKind::volatile;
            attribute :>> deadlineMs = 60 [milli*s];
        }
    }
}

interface scanToNavigation : RosTopicInterface
    connect nodeLidar.scanPublisher to nodeNavigation.scanSubscriber;

part hostUbuntuOs : OperatingSystem {
    part sharedKernel : OperatingSystemKernel;
}
part mappingContainer : Container { ref :>> image = imageRuntime; }

allocation : BuildsInto allocate swNavigation to imageRuntime;
allocation runtimeImageDeployment : DeploysTo allocate imageRuntime to nodeComputeUnit {
    attribute :>> deploymentKind = DeploymentKind::containerized;
}
allocation : DeployedOn allocate hostUbuntuOs to nodeComputeUnit;
allocation : DeployedOn allocate rosRuntime to hostUbuntuOs;
allocation : DeployedOn allocate mappingContainer to rosRuntime;
allocation : DeployedOn allocate nodeLidar to mappingContainer;
```

## Views

- An [interconnection view](../views/interconnection.md) of nodes, their ports
  and topic interfaces is the natural picture of a ROS graph.
- A [sequence view](../views/sequence.md) shows a service call or an action's
  goal–feedback–result exchange.
- An allocation [grid](../views/grid.md) and **Realization** tree show which
  modules build into which image and how nodes stack on containers, host OS, and
  compute hardware.

Try it: `memo-architect --example ros-mobile-robot`.
