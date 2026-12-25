<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#1565C0"><svg viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></span><h1>Capabilities &amp; Features <span class="memo-route-pill">/capabilities</span> <span class="memo-route-pill">/features</span></h1></div>

**Capabilities** capture the high-level operational abilities required by the device's `IntendedUse`. **Features** capture product-line value propositions and selectable variants across releases.

## How Capabilities Link to Systems

- `IntendedUse` requires an `OperationalCapability` via `RequiresCapability`.
- An `OperationalCapability` enables one or more `UseCase`s via `EnablesUseCase`.
- A `System` or component delivers that capability via `#RealizesCapability`:

```sysml
#RealizesCapability dependency from mySystem to myOperationalCapability;
```

## How Features Link to Systems & Releases

- A `ProductFeature` states its `valueProposition`, `targetUsers`, `successMeasure`, and `assumptions`.
- Systems, components, or native SysML `variant` parts implement a feature via `#RealizesFeature`.
- A `ReleaseRecord` chooses which features ship in a release via `#SelectsFeature`, and `#ShowsView` curates the views that demonstrate the feature:

```sysml
#RealizesFeature dependency from mySystem::variantA to myProductFeature;
#SelectsFeature dependency from myRelease to myProductFeature;
```
