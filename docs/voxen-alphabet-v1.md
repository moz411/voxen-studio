
# Voxen Alphabet Exchange v1 (VXA)

An autonomous package is a ZIP, extension .vxa.zip for one glyph or .zip
for an alphabet. All paths are relative, UTF-8, with no traversal.

## Package layout

- manifest.json: format voxen-alphabet, version 1, coordinate system
  glTF Y-up, unit meter, font details, settings and glyph list.
- materials/surface.glsl: reusable GLSL ES 3.0 material function (not a full fragment shader).
- materials/parameters.json: palette, speed, animation, face colors, uniforms.
- glyphs/U0041.glb ...: independent binary glTF 2.0 meshes with PBR fallback.
- fonts/source.woff, source.ttf or source.otf: original font bytes (when available),
  included by ShaderLab to allow deterministic re-generation.

Glyph IDs use U plus uppercase hexadecimal Unicode code point, at least four
digits, e.g. U0041 and U00E9. Each GLB contains one independently manipulable
mesh with the glyph identifier in its name.

## GLSL material ABI

Shader source MUST export:

    vec4 material(vec3 position, vec2 uv, float time);

It MUST NOT include #version, a main() function, sampler dependencies,
gl_FragCoord, or custom uniform declarations. The host injects:

    uniform vec3 uPrimary;
    uniform vec3 uSecondary;
    uniform float uScale;

position is local object-space position in meters; uv is interpolated
from glyph geometry, time is seconds, and RGBA is linear / straight alpha.
Palette uniforms use linear RGB at runtime (hex colors in JSON are sRGB).
The same function is applied to all glyphs and all faces; host may multiply
by a per-face tint. The host advances time only for animation != None and
may scale time by speed. uScale is dimensionless.

The GLSL contract targets WebGL2 GLSL ES 3.0; Quest 3 native Vulkan shaders
need a translation/validation layer, and GLSL-to-SPIR-V compatibility is
not assumed. A host must enforce bounds for untrusted procedural shaders.

## GLB fallback and quality

GLBs are valid standalone glTF 2.0 containing actual triangle geometry
and standard glTF PBR materials (front/back/side groups). The procedural
shader is not embedded as a glTF extension. A viewer ignoring VXA still renders
the mesh with flat fallback colors.

Voxen importer roadmap: read manifest; create one scene object per GLB; preserve
local transform, collision/animation state and persistence as ordinary voxen;
translate/compile the single material function into its native rendering pipeline.
No existing Voxen import support is implied by this format specification.

The editable base color is supplied through uPrimary (settings.baseColor). Preview lighting is not part of the exported material.
