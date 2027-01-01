/* One pass per layer: takes what is already painted, the new layer, and gives both together.
   Row 0 of every texture is the top of the document; only the last step to the screen turns it over. */

export const VERTEX = `#version 300 es
in vec2 aCorner;
out vec2 vAt;
uniform bool uTurn;
void main() {
  vAt = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner.x, uTurn ? -aCorner.y : aCorner.y, 0.0, 1.0);
}`

export const LAYER = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uBackdrop;
uniform sampler2D uLayer;
uniform vec4 uView;   // Piece of the document being drawn
uniform vec4 uBox;    // Where the layer sits in the document
uniform vec4 uPart;   // Piece of the layer that the texture holds
uniform float uOpacity;
uniform int uBlend;
uniform float uGain, uContrast, uLift, uSaturation, uWarmth, uFade, uVignette;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

vec3 adjust(vec3 c, vec2 at) {
  c = pow(max(c, 0.0), vec3(2.2)) * uGain;
  c = pow(c, vec3(1.0 / 2.2));
  float fLight = dot(c, LUMA);
  c += uLift * (1.0 - smoothstep(0.0, 0.6, fLight)) * fLight;
  c = (c - 0.5) * uContrast + 0.5;
  c = mix(vec3(dot(c, LUMA)), c, uSaturation);
  c *= vec3(1.0 + uWarmth, 1.0, 1.0 - uWarmth);
  c = c * (1.0 - uFade) + uFade * 0.45;
  float fEdge = smoothstep(0.35, 0.85, distance(at, vec2(0.5)));
  c = uVignette > 0.0 ? c * (1.0 - uVignette * fEdge) : mix(c, vec3(1.0), -uVignette * fEdge);
  return clamp(c, 0.0, 1.0);
}
vec3 blend(vec3 b, vec3 l) {
  if (uBlend == 1) return b * l;
  if (uBlend == 2) return 1.0 - (1.0 - b) * (1.0 - l);
  if (uBlend == 3) return mix(2.0 * b * l, 1.0 - 2.0 * (1.0 - b) * (1.0 - l), step(0.5, b));
  return l;
}
void main() {
  vec4 oBack = texture(uBackdrop, vAt);
  vec2 oInLayer = (uView.xy + vAt * uView.zw - uBox.xy) / uBox.zw;
  if (any(lessThan(oInLayer, vec2(0.0))) || any(greaterThan(oInLayer, vec2(1.0)))) { oColor = oBack; return; }
  vec4 oLayer = texture(uLayer, (oInLayer - uPart.xy) / uPart.zw);
  vec3 oFace = blend(oBack.rgb, adjust(oLayer.rgb, oInLayer));
  oColor = vec4(mix(oBack.rgb, oFace, oLayer.a * uOpacity), 1.0);
}`

export const COPY = `#version 300 es
precision highp float;
in vec2 vAt;
out vec4 oColor;
uniform sampler2D uLayer;
void main() { oColor = vec4(texture(uLayer, vAt).rgb, 1.0); }`
