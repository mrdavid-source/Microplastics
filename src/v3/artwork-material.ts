import { ShaderMaterial, Texture, Vector2 } from 'three'

export function createArtworkMaterial(transparent: boolean, aspect: number, softness: number, trimmed = false) {
  const uniforms = {
    image: { value: null as Texture | null }, center: { value: new Vector2() },
    radius: { value: 1 }, shadow: { value: 1 }, gain: { value: 1 },
    aspect: { value: aspect }, softness: { value: softness }, defocus: { value: 0 },
    sourceTexel: { value: new Vector2() }, focusWeight: { value: 0 }, depthShift: { value: new Vector2() },
  }
  const material = new ShaderMaterial({ uniforms, transparent, depthWrite: false,
    vertexShader: [
      'varying vec2 artworkUV, textureUV;',
      trimmed ? 'attribute vec2 artUV;' : '',
      'void main() { artworkUV = ' + (trimmed ? 'artUV' : 'uv') + '; textureUV = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D image;',
      'uniform vec2 center;',
      'uniform vec2 sourceTexel, depthShift;',
      'uniform float radius, shadow, gain, aspect, softness;',
      'uniform float defocus, focusWeight;',
      'varying vec2 artworkUV, textureUV;',
      'void main() {',
      '  float edge = smoothstep(0.0, 0.06, min(artworkUV.x, 1.0 - artworkUV.x));',
      '  edge *= smoothstep(0.0, 0.06, min(artworkUV.y, 1.0 - artworkUV.y));',
      '  float nearField = smoothstep(0.16, 0.8, 1.0 - artworkUV.y);',
      '  vec2 sampleUV = textureUV + depthShift * sourceTexel * nearField * edge;',
      '  vec4 ink = texture2D(image, sampleUV);',
      '  if (ink.a < 0.004) discard;',
      '  vec2 offset = vec2(artworkUV.x, 1.0 - artworkUV.y) - center;',
      '  offset.x *= aspect;',
      '  float lit = 1.0 - smoothstep(radius * (1.0 - softness), radius, length(offset));',
      '  float blur = defocus * focusWeight * (1.0 - lit);',
      '  if (blur > 0.4) {',
      '    vec2 stepUV = sourceTexel * blur;',
      '    vec4 a = texture2D(image, sampleUV + vec2(stepUV.x, 0.0));',
      '    vec4 b = texture2D(image, sampleUV - vec2(stepUV.x, 0.0));',
      '    vec4 c = texture2D(image, sampleUV + vec2(0.0, stepUV.y));',
      '    vec4 d = texture2D(image, sampleUV - vec2(0.0, stepUV.y));',
      '    float weight = a.a + b.a + c.a + d.a;',
      '    vec3 neighbors = a.rgb * a.a + b.rgb * b.a + c.rgb * c.a + d.rgb * d.a;',
      '    ink.rgb = (ink.rgb * 2.0 + neighbors) / (2.0 + weight);',
      '  }',
      '  gl_FragColor = vec4(ink.rgb * mix(shadow, gain, lit), ink.a);',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
  })
  return { material, uniforms }
}
