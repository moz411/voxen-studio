// Convert single-pass screen shaders to a portable UV material.
export function convertShader(input){
 let code=input.replace(/^\uFEFF/,'').trim();
 const clean=s=>s.replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
 if(/\bvec4\s+material\s*\(/.test(clean(code)))return {code,format:'ShaderLab'};
 const toy=/\bvoid\s+mainImage\s*\(/.test(clean(code));
 if(!toy&&!/\bvoid\s+main\s*\(/.test(clean(code)))throw Error('No material(), main() or mainImage() entry point found.');
 if(/\b(?:iChannel\w*|sampler\w*|texture(?:2D|Cube|Lod|Grad|Size)?|texelFetch|iFrame|iDate|iSampleRate|iTimeDelta|iFrameRate|dFdx|dFdy|fwidth)\b/.test(clean(code)))throw Error('External textures, frame-dependent inputs and derivatives are not supported by portable materials.');
 code=code.replace(/^\s*#version[^\n]*$/gm,'').replace(/^\s*#ifdef\s+GL_ES\s*\n([\s\S]*?)^\s*#endif\s*$/gm,'$1').replace(/^\s*precision\s+\w+\s+\w+\s*;/gm,'');
 code=code.replace(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?(?:vec[234]|float)\s+(?:u_resolution|u_mouse|u_time|iResolution|iTime|iMouse)\s*;/g,'');
 if(/\buniform\b/.test(clean(code)))throw Error('Unsupported custom uniforms. Convert them to constants or host material parameters.');
 const output=code.match(/(?:layout\s*\([^)]*\)\s*)?\bout\s+vec4\s+(\w+)\s*;/);
 if(output)code=code.replace(output[0],'');
 const aliases={u_resolution:'vec2(1024.0)',iResolution:'vec3(1024.0,1024.0,1.0)',u_time:'sl_import_time',iTime:'sl_import_time',u_mouse:'vec2(0.0)',iMouse:'vec4(0.0)',gl_FragCoord:'vec4(sl_import_uv*1024.0,0.0,1.0)',gl_FragColor:'sl_import_color'};
 if(output)aliases[output[1]]='sl_import_color';
 code=code.replace(/\b[A-Za-z_]\w*\b/g,word=>Object.hasOwn(aliases,word)?aliases[word]:word);
 if(!toy)code=code.replace(/\bvoid\s+main\s*\(\s*(?:void\s*)?\)/,'void sl_import_main()');
 const globals='vec2 sl_import_uv;\nfloat sl_import_time;\nvec4 sl_import_color;\n';
 const wrapper='\nvec4 material(vec3 position, vec2 uv, float time){\n sl_import_uv=uv; sl_import_time=time; sl_import_color=vec4(0.0,0.0,0.0,1.0);\n '+(toy?'mainImage(sl_import_color, uv*1024.0);':'sl_import_main();')+'\n return sl_import_color;\n}\n';
 return {code:globals+code+wrapper,format:toy?'Shadertoy':'GLSL'};
}
