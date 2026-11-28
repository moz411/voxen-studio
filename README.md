# Shaders

Lightweight, local-first GLSL shader playground for Voxen / Meta Quest 3 experimentation.

**Live application:** https://mylab33.github.io/shaders/

## MVP
- Live WebGL2 fragment preview (GLSL ES 3.0)
- Editable shader source and compiler diagnostics
- Built-in vortex and plasma presets
- Local browser persistence and JSON import/export
- No login, API server, database or dependencies

## AI assistant (BYOK)
Enter your own OpenAI API key and prompt. Requests go directly to the OpenAI Responses API from your browser. The key is not persisted by the application; browser JavaScript can access it, so use a dedicated restricted key and revoke it after use if needed. API billing is separate from ChatGPT subscriptions. Generate, modify or repair shaders. No backend is required; browser CORS and API access must permit requests.

## Run

Open via a static HTTP server (ES modules require HTTP; opening file:// directly may fail):

```sh
python3 -m http.server 8080
# http://localhost:8080
```

Or run as a container:

```sh
docker build -t voxen-studio .
docker run --rm -p 8080:80 voxen-studio
```

## Planned

- AI agent/MCP bridge: shader generation, render capture, validation, feedback loop
- WebGPU and Vulkan/SPIR-V adaptation
- Uniform inspector, texture inputs and panorama preview
- Voxen-specific shader bundle export

MCP is **not connected yet**. Browser WebGL2 shader compilation does not ensure Vulkan compatibility.
