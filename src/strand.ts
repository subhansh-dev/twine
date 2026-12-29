// Two tubular meshes follow a moving frame along the same closed space curve.
// The vertex shader updates the braid without rebuilding any buffers per frame.
const vertex = `#version 300 es
precision highp float;
uniform vec2 turn;
uniform float clock;
uniform float aspect;
out vec3 normal, tangent, position;
out vec2 uv;
out float contact;
flat out float strand;
const float TAU = 6.283185307;
mat2 rotate(float t) {
  float c=cos(t),s=sin(t);
  return mat2(c,s,-s,c);
}
vec3 center(float t) {
  return vec3(1.72*sin(t), .82*sin(2.*t), .78*cos(t));
}
vec3 direction(float t) {
  return normalize(vec3(1.72*cos(t),1.64*cos(2.*t),-.78*sin(t)));
}
vec3 radial(float t,float phase){
  vec3 d=direction(t);
  vec3 axis=normalize(vec3(-d.y,d.x,0.));
  float spin=3.*t+phase;
  return axis*cos(spin)+cross(d,axis)*sin(spin);
}
vec3 curve(float t,float phase) {
  return center(t)+.211*radial(t,phase);
}
vec3 orient(vec3 p){
  p.xz=rotate(turn.x+.13*sin(.39*clock))*p.xz;
  p.yz=rotate(turn.y-.15+.16*sin(.55*clock))*p.yz;
  p.xy=rotate(.365+.045*sin(.42*clock))*p.xy;
  return p;
}
void main(){
  strand=float(gl_InstanceID);
  uv=vec2(float(gl_VertexID/41)/448.,float(gl_VertexID%41)/40.);
  float t=uv.x*TAU, a=uv.y*TAU;
  float phase=.62 + strand*TAU*.5 - clock*.55;
  vec3 outward=radial(t,phase);
  vec3 along=normalize(curve(t+.003,phase)-curve(t-.003,phase));
  vec3 n=normalize(cross(along,outward));
  vec3 face=n*sin(a)+cross(n,along)*cos(a);
  vec3 p=curve(t,phase)+.202*face;
  contact=.5+.5*dot(face,outward);
  normal=orient(face);
  tangent=orient(along);
  position=orient(p);
  float perspective=1./(1.-position.z*.061);
  float fit=min(.425,.527/aspect);
  gl_Position=vec4(position.xy*vec2(1.,aspect)*perspective*fit,-position.z*.29,1.);
}
`;
const fragment = `#version 300 es
precision highp float;
in vec3 normal,tangent,position;
in vec2 uv;
in float contact;
flat in float strand;
uniform float clock;
out vec4 color;
float band(float d,float width){
  return exp(-d*d/(width*width));
}
void main(){
  vec3 T=normalize(tangent);
  vec3 N=normalize(normal);
  // Longitudinal micro-fluting, faded out at grazing angles to prevent moiré.
  float rib=uv.y*32.+uv.x*7.-clock*.16;
  float mask=1.-smoothstep(.15,.55,fwidth(rib));
  float groove=pow(.5+.5*cos(rib*6.2831853),6.)*mask;
  N=normalize(N+cross(T,N)*.14*sin(6.2831853*rib)*mask);
  vec3 V=normalize(vec3(0,0,16)-position);
  vec3 R=reflect(-V,N);
  float diffuse=.5+.5*dot(N,normalize(vec3(-.38,.8,.6)));
  float fresnel=pow(1.-clamp(dot(N,V),0.,1.),3.);
  float sky=smoothstep(-.65,.86,R.y);
  float strip=band(R.y+.32*R.x-.62,.155);
  float soft=band(R.y+.32*R.x-.57,.42);
  float rim=band(R.y-.2*R.x+.67,.075);
  float bounce=band(R.x-.82,.2)*smoothstep(-.4,.5,R.z);
  float glint=pow(max(0.,dot(R,normalize(vec3(.35,.83,.53)))),24.);
  float ao=.33+.67*smoothstep(0.,.52,contact);
  ao*=.58+.42*smoothstep(-1.15,.4,position.z);
  vec3 graphite=vec3(.038,.038,.041)+vec3(.12,.12,.122)*sky*diffuse;
  vec3 vermilion=mix(vec3(.48,.05,.009),vec3(1.15,.325,.065),diffuse);
  vec3 base=mix(graphite,vermilion,strand);
  vec3 tint=mix(vec3(.95,.97,1.),vec3(1.,.65,.41),strand);
  vec3 reflected=(soft*.17+strip*.34+rim*.23+bounce*.27+glint*.32)*tint;
  vec3 lit=(base+reflected+fresnel*vec3(.46,.44,.39))*(1.-.39*groove)*ao;
  color=vec4(lit,1.);
}
`;

function indices() {
  const data = new Uint16Array(448 * 40 * 6);
  let i = 0;
  for (let u = 0; u < 448; u++) {
    for (let v = 0; v < 40; v++) {
      const k = u * 41 + v;
      data.set([k, k + 1, k + 41, k + 41, k + 1, k + 42], i);
      i += 6;
    }
  }
  return data;
}

export function createStrands(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!gl) return;
  const program = gl.createProgram();
  if (!program) return;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("Twine 3D unavailable", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return;
  }
  const mesh = indices();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  const turn = gl.getUniformLocation(program, "turn"),
    clock = gl.getUniformLocation(program, "clock"),
    aspect = gl.getUniformLocation(program, "aspect");
  gl.enable(gl.DEPTH_TEST);
  return {
    draw(time: number, yaw: number, pitch: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(aspect, canvas.width / canvas.height);
      gl.uniform2f(turn, yaw, pitch);
      gl.uniform1f(clock, time);
      gl.drawElementsInstanced(
        gl.TRIANGLES,
        mesh.length,
        gl.UNSIGNED_SHORT,
        0,
        2,
      );
    },
    dispose() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
