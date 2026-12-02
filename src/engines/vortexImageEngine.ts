export interface ImageLayer {
  id: string;
  type: 'crop' | 'filter' | 'brightness' | 'contrast' | 'vignette';
  value: number;
}

export class VortexImageEngineManager {
  public static processEditStack(layers: ImageLayer[]): string {
    return 'processed_image_uri';
  }
}
