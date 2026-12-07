import { MigrationInterface, QueryRunner } from "typeorm";

// email es la identidad de login en todo el sistema (AuthService.login resuelve
// el tenant desde el email, sin selector de taller): register/createTenantByAdmin
// ya lo tratan como unico global (findByEmailAcrossTenants), pero createEmployee/
// updateEmployee solo chequeaban dentro del tenant actual -- dos talleres podian
// terminar con el mismo email en filas distintas, y login (findOneBy sin ORDER BY)
// elegia una fila arbitraria entre las dos. A diferencia de una columna de negocio
// tenant-scoped (numero_control, clave), esta es la excepcion deliberada: el UNIQUE
// va global, no compuesto con tenant_id, porque asi ya se comporta la autenticacion.
// Normaliza a minuscula/trim antes del constraint: el codigo de aplicacion ahora
// normaliza en el mismo sentido (ver normalizeEmail), pero sin esto las filas viejas
// con mayusculas distintas podrian chocar o quedar inconsistentes con las nuevas.
export class AddGlobalUniqueConstraintToUsersEmail1795600000030 implements MigrationInterface {
  name = "AddGlobalUniqueConstraintToUsersEmail1795600000030";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "usuarios" SET "email" = LOWER(TRIM("email"))
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_usuarios_email" ON "usuarios" ("email")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "public"."UQ_usuarios_email"
    `);
  }
}
