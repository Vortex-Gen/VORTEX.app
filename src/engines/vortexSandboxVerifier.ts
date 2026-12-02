export class VortexSandboxVerifier {
  public static verifyCode(code: string): { success: boolean; error?: string } {
    try {
      new Function(code);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }
}
