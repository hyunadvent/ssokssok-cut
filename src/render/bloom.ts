/**
 * 빛 번짐(밤·저승) 후처리. 모습은 EffectComposer(RenderPass → UnrealBloomPass → OutputPass)와 같고 화면 전체를 칠하는 횟수를 줄였다.
 * - 번진 빛을 다중 표본 버퍼에 다시 더하지 않고, 화면에 옮기는 마지막 한 번에 장면과 함께 합친다(버퍼 되읽기·두 번째 합치기가 없다)
 * - 깊이는 옮기지 않는다
 * - 색은 픽셀당 8바이트(반정밀) 대신 4바이트(R11F_G11F_B10F)로 저장한다. 못 쓰는 기기는 반정밀로 돌아간다
 */
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

const SAMPLES = 2;
const DIR_X = new THREE.Vector2(1, 0);
const DIR_Y = new THREE.Vector2(0, 1);

/** 4바이트 부동소수 색으로 다중 표본 그리기를 할 수 있는지 */
function packedFloatOk(r: THREE.WebGLRenderer): boolean {
  const gl = r.getContext() as WebGL2RenderingContext;
  if (!gl.getExtension("EXT_color_buffer_float")) return false;
  const s = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES) as Int32Array | null;
  return !!s && s.length > 0 && s[0] >= SAMPLES;
}

export class Bloom {
  /** 장면을 그리는 버퍼(셰이더를 미리 만들 때도 이 버퍼를 건다) */
  readonly target: THREE.WebGLRenderTarget;
  private pass: UnrealBloomPass;
  private quad = new FullScreenQuad();
  private final: THREE.ShaderMaterial;

  private r: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.Camera;

  constructor(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, strength: number, radius: number, threshold: number) {
    this.r = r;
    this.scene = scene;
    this.camera = camera;
    const color: Pick<THREE.RenderTargetOptions, "type" | "format"> = packedFloatOk(r)
      ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat }
      : { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    this.target = new THREE.WebGLRenderTarget(1, 1, { ...color, samples: SAMPLES, resolveDepthBuffer: false, resolveStencilBuffer: false });
    this.pass = new UnrealBloomPass(new THREE.Vector2(4, 4), strength, radius, threshold);
    for (const t of [this.pass.renderTargetBright, ...this.pass.renderTargetsHorizontal, ...this.pass.renderTargetsVertical]) Object.assign(t.texture, color);
    this.final = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: this.target.texture }, tBloom: { value: this.pass.renderTargetsHorizontal[0].texture } },
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: `
        uniform sampler2D tScene;
        uniform sampler2D tBloom;
        varying vec2 vUv;
        void main() {
          gl_FragColor = vec4(texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false,
      depthWrite: false,
    });
  }

  /** 실제 픽셀 크기. 번짐은 1/4 해상도로 계산한다(UnrealBloomPass가 받은 크기를 절반으로 줄인다) */
  setSize(w: number, h: number) {
    this.target.setSize(Math.max(1, w), Math.max(1, h));
    this.pass.setSize(Math.max(4, Math.round(w / 2)), Math.max(4, Math.round(h / 2)));
  }

  render() {
    const { r, pass } = this;
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);

    // 아래는 버퍼를 통째로 덮어 그리므로 지우지 않는다
    const autoClear = r.autoClear;
    r.autoClear = false;
    const high = pass.materialHighPassFilter;
    high.uniforms["tDiffuse"].value = this.target.texture;
    high.uniforms["luminosityThreshold"].value = pass.threshold;
    this.draw(high, pass.renderTargetBright);
    let input = pass.renderTargetBright;
    pass.separableBlurMaterials.forEach((m, i) => {
      m.uniforms["colorTexture"].value = input.texture;
      m.uniforms["direction"].value = DIR_X;
      this.draw(m, pass.renderTargetsHorizontal[i]);
      m.uniforms["colorTexture"].value = pass.renderTargetsHorizontal[i].texture;
      m.uniforms["direction"].value = DIR_Y;
      this.draw(m, pass.renderTargetsVertical[i]);
      input = pass.renderTargetsVertical[i];
    });
    pass.compositeMaterial.uniforms["bloomStrength"].value = pass.strength;
    pass.compositeMaterial.uniforms["bloomRadius"].value = pass.radius;
    this.draw(pass.compositeMaterial, pass.renderTargetsHorizontal[0]);
    r.autoClear = autoClear;
    this.draw(this.final, null);
  }

  private draw(m: THREE.Material, to: THREE.WebGLRenderTarget | null) {
    this.r.setRenderTarget(to);
    this.quad.material = m;
    this.quad.render(this.r);
  }
}
