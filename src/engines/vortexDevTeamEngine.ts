import { getVortexDb } from '../db/vortexSqliteRag';

export interface ProjectBlueprint {
  name: string;
  description: string;
  fileTree: string[];
  tasks: string[];
}

export class VortexDevTeamEngine {
  public static async createProject(name: string, description: string): Promise<string> {
    const db = await getVortexDb();
    const id = 'proj_' + Date.now();
    await db.runAsync(
      'INSERT INTO projects (id, name, description, blueprint, status, created_at) VALUES (?, ?, ?, ?, ?, ?);',
      [id, name, description, JSON.stringify({ fileTree: ['App.js', 'package.json'], tasks: ['Setup'] }), 'BUILDING', Date.now()]
    );
    return id;
  }
}
