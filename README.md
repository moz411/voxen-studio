# ShaderLab Alphabet Studio

Frontend-only editor to create artistic 2D/3D alphabets for Voxen / Meta Quest 3.

Live: https://mylab33.github.io/shaders/

## Workflow

Alphabet → Texture → Extrusion → Refine → Export. Always includes A–Z, a–z
and 0–9. Optional accents, punctuation and custom Unicode characters.
Font outlines are parsed from TTF / OTF / WOFF via OpenType and extruded
using Three.js. Built-in Roboto/Inter fonts are loaded from CDN.

Texture generation optionally uses your own restricted OpenAI project key
directly in the browser, with no backend. Preview, import, and export do
not require a key. A reference image can be supplied. A shared portable GLSL material function
is compiled with WebGL2. No effects or animation by default.

The preview uses OrbitControls; characters are selected in an alphabet grid.
Extrusion modes: Flat, Linear, Bevel, Inflated, Twist and Outline.
Independent GLB export has PBR fallback materials. The VXA ZIP package includes
the GLB, shader, parameters, and font file. Import VXA to resume editing.
See the VXA v1 specification in docs/voxen-alphabet-v1.md.

## Develop and test

    python3 -m http.server 8080
    npm test
    npm run check
    docker build -t shaderlab .
    docker run --rm -p 8080:80 shaderlab

Existing GitHub Actions builds and publishes an OCI image and also runs
Node tests and JavaScript static syntax checks.

## Limitations

Three.js, OpenType and JSZip load from public CDNs at runtime; the first
load needs connectivity. The user's OpenAI key is exposed to browser
JavaScript. ShaderLab keeps it only in page memory and no longer reads or
writes browser-saved credentials. If an older version saved the key, remove
that entry separately in your browser’s password manager. CORS policies apply.
GLB exports a standard PBR fallback; portable GLSL resides in the VXA ZIP
package, not a glTF extension. The native Voxen importer is future work.
GLSL ES 3.0 WebGL2 is not directly equivalent to Vulkan GLSL.

## Standalone texture mode
Choose Texture at the start. Preview on plane, sphere, cube or cylinder. Export GLSL, a 1024px PNG snapshot, or VXMAT v1 ZIP (manifest.json, materials/surface.glsl, materials/parameters.json). Import VXMAT or GLSL in either mode. Seamless is an AI instruction, not a mathematical guarantee.

## Unified sessions
Texture → Refine → Alphabet → Extrusion → Export Full. Sessions are stored in browser IndexedDB; each page load starts a new session. The full VXA ZIP contains the font, all glyph GLBs, shared GLSL and material parameters. API credentials are not stored in session records.

External shader import supports single-pass GLSL main() and Shadertoy mainImage() via UV coordinates and virtual 1024×1024 resolution. Mouse inputs are zero. External textures, multipass feedback and unsupported uniforms are rejected.
