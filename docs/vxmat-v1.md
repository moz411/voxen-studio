# VXMAT v1 (draft interoperability contract)

UTF-8 JSON, extension .vxmat. Required fields: format ("voxen-material"), version (1), name, domain ("surface"), language ("glsl"), projection ("uv" or "triplanar"), animated (boolean), source (string). Optional seamless (boolean), parameters (object with scale > 0, speed >= 0, roughness and metallic in [0,1]; defaults 1,1,0.5,0).

Source is a portable GLSL function library, with entry point:
```glsl
vec4 material(vec3 position, vec2 uv, float time);
```
Return straight-alpha linear RGBA. No #version, main, uniforms, samplers, external includes, stage-specific inputs or derivatives. Use bounded loops. Hosts compile with GLSL ES 300 or Vulkan GLSL 450 wrappers. Position is object-local in meters, UV is normalized with bottom-left origin. Hosts apply scale to both coordinates; time is elapsed seconds multiplied by speed, or zero when animated is false. For triplanar projection hosts evaluate the function on YZ, XZ and XY coordinates and blend by normalized absolute object-space normal components. For 2D use UV projection. Reject unsupported versions and retain previous material on compilation failure.

## glTF transport
Attach the full VXMAT object at materials[i].extensions.MYLAB33_material_procedural. List the extension in extensionsUsed, not extensionsRequired. Provide a standard baseColorTexture PNG fallback baked at time zero, with TEXCOORD_0 and appropriate sRGB encoding. Ordinary glTF readers can ignore the extension. Procedural rendering replaces the fallback rather than multiplying it. Preserve the source on re-export. Triplanar baking may require a dedicated UV atlas.

## Validation
Validate JSON and finite numeric parameters before compilation. Compile off the render thread where supported; bound source size and complexity, cache compiled shaders and retain fallback on failure. Runtime support and cross-engine visual parity require tests; this document does not assert implementation.
