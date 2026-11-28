// Compile-time declarations for the Three.js 0.181.0 API used by this app.
declare module 'three' {
  export class Color { constructor(value:string|number); }
  export class Vector2 { set(x:number,y:number):Vector2; }
  class Vector3 { x:number;y:number;z:number;set(x:number,y:number,z:number):Vector3;setScalar(n:number):Vector3; }
  export class Object3D { position:Vector3;scale:Vector3;rotation:Vector3;castShadow:boolean;receiveShadow:boolean;visible:boolean;userData:{index?:number;key?:string};add(...items:Object3D[]):Object3D;clear():Object3D; }
  export class Scene extends Object3D { background:Color|null; }
  export class Group extends Object3D {}
  class BufferGeometry { readonly isBufferGeometry:true; }
  export class BoxGeometry extends BufferGeometry { constructor(w:number,h:number,d:number); }
  export class IcosahedronGeometry extends BufferGeometry { constructor(radius:number,detail:number); }
  export class ConeGeometry extends BufferGeometry { constructor(radius:number,height:number,segments:number); }
  export class CylinderGeometry extends BufferGeometry { constructor(top:number,bottom:number,height:number,segments:number); }
  export class SphereGeometry extends BufferGeometry { constructor(radius:number,widthSegments:number,heightSegments:number); }
  export class MeshStandardMaterial { constructor(options:{color:number|Color;roughness:number;flatShading:boolean}); }
  export class MeshBasicMaterial { constructor(options:{color:number;transparent:boolean;opacity:number}); }
  export class Mesh<M> extends Object3D { constructor(geometry:BufferGeometry,material:M);geometry:BufferGeometry;material:M; }
  export class OrthographicCamera extends Object3D {
    constructor(left:number,right:number,top:number,bottom:number,near:number,far:number);
    left:number;right:number;top:number;bottom:number;zoom:number;lookAt(x:number,y:number,z:number):void;updateProjectionMatrix():void;
  }
  export class WebGLRenderer {
    constructor(options:{antialias:boolean;alpha:boolean});
    domElement:HTMLCanvasElement;shadowMap:{enabled:boolean;type:number};outputColorSpace:string;
    setPixelRatio(n:number):void;setSize(width:number,height:number):void;render(scene:Scene,camera:OrthographicCamera):void;dispose():void;
  }
  export const PCFSoftShadowMap:number;
  export const SRGBColorSpace:string;
  export class HemisphereLight extends Object3D { constructor(sky:number,ground:number,intensity:number); }
  export class DirectionalLight extends Object3D {
    constructor(color:number,intensity:number);
    shadow:{mapSize:Vector2;camera:OrthographicCamera;bias:number};
  }
  export class Raycaster { setFromCamera(pointer:Vector2,camera:OrthographicCamera):void;intersectObjects(objects:Object3D[],recursive:boolean):{object:Object3D}[]; }
  export const MathUtils:{clamp(value:number,min:number,max:number):number};
}
