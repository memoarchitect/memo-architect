package memo_vehicle_routing_views {
    private import memo_vehicle_routing::*;
    private import memo_viewpoints_definitions::*;
    private import memo_core_enumerations::*;
    private import memo_core_common::*;
    private import memo_viewpoints_logical_logical_viewpoint::*;

    view vehicleInterconnection : MemoDiagramView {
        @MemoIdentity { :>> label = "Vehicle interconnection"; :>> shortDescription = "Follow the connections between the drivetrain, controller and braking system."; }
        ref :>> viewpointDefinition = logicalArchitectureViewpoint;
        expose memo_vehicle_routing::*;
        attribute depth = 5;
        attribute :>> viewKind = DiagramViewKind::interconnection;
        attribute :>> diagramType = "ibd";
    }
}
