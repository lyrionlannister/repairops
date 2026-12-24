import { singleton } from "tsyringe";
import { RegisterUserDto } from "../dtos/register-user.dto.js";
import { LoginUserDto } from "../dtos/login-user.dto.js";
import { CreateEmployeeDto } from "../dtos/create-employee.dto.js";
import { UpdateEmployeeDto } from "../dtos/update-employee.dto.js";
import { User } from "../entities/user.entity.js";
import { Tenant } from "../../../core/tenancy/entities/tenant.entity.js";
import type { BranchAssignment } from "../../branches/services/user-branch.service.js";
import type { RoleDto } from "../../authz/services/role.service.js";
import { TenantRegistrationService } from "./tenant-registration.service.js";
import { EmployeeService } from "./employee.service.js";
import { SessionService } from "./session.service.js";
import { EmailVerificationService } from "./email-verification.service.js";
import type { LoginResult, PublicUser, SessionUser } from "../types/auth.types.js";

// Re-export para los consumidores existentes (core/http/error-response y
// tests): la clase vive en EmployeeService, que es quien la lanza.
export { UserRoleRuleError } from "./employee.service.js";
export type { LoginResult, PublicUser, SessionUser } from "../types/auth.types.js";

// Fachada de identidad: la API pública que usan los controladores, sin
// lógica propia. Cada responsabilidad vive en su servicio (SRP):
// - TenantRegistrationService: registro, invitaciones, alta de tenants.
// - EmployeeService: empleados del tenant y techo de delegación de roles.
// - SessionService: login (+ MFA), refresh/revocación y usuario de sesión.
// - EmailVerificationService: código de verificación de correo.
@singleton()
export class AuthService {
  constructor(
    private tenantRegistrationService: TenantRegistrationService,
    private employeeService: EmployeeService,
    private sessionService: SessionService,
    private emailVerificationService: EmailVerificationService,
  ) {}

  register(
    data: RegisterUserDto & { invitationToken?: string },
    remoteIp?: string,
    requestHost?: string,
  ): Promise<{ owner: SessionUser; token: string; refreshToken: string }> {
    return this.tenantRegistrationService.register(data, remoteIp, requestHost);
  }

  createTenantByAdmin(
    data: RegisterUserDto,
    requestHost?: string,
  ): Promise<{ owner: PublicUser; tenant: Tenant }> {
    return this.tenantRegistrationService.createTenantByAdmin(data, requestHost);
  }

  createInvitation(input: {
    email?: string | null;
    expiresInDays?: number;
    createdByAdminId: string | null;
  }): Promise<{ token: string; expiresAt: Date }> {
    return this.tenantRegistrationService.createInvitation(input);
  }

  listPendingInvitations(): Promise<
    Array<{ publicId: string; email: string | null; expiresAt: Date; createdAt: Date }>
  > {
    return this.tenantRegistrationService.listPendingInvitations();
  }

  registerPlatformAdmin(data: RegisterUserDto): Promise<User> {
    return this.tenantRegistrationService.registerPlatformAdmin(data);
  }

  getAllUsers(): Promise<Array<PublicUser & BranchAssignment & { mfaEnrolled: boolean }>> {
    return this.employeeService.getAllUsers();
  }

  createEmployee(data: CreateEmployeeDto): Promise<PublicUser> {
    return this.employeeService.createEmployee(data);
  }

  updateEmployee(id: string, data: UpdateEmployeeDto): Promise<PublicUser | null> {
    return this.employeeService.updateEmployee(id, data);
  }

  listEmployees(): Promise<
    Array<
      Pick<User, "id" | "publicId" | "firstName" | "lastName" | "isActive"> & {
        roles: string[];
        systemRoleKeys: string[];
      }
    >
  > {
    return this.employeeService.listEmployees();
  }

  getEmployeeName(id: string): Promise<string | null> {
    return this.employeeService.getEmployeeName(id);
  }

  getMe(id: string): Promise<SessionUser | null> {
    return this.sessionService.getMe(id);
  }

  listRoles(): Promise<RoleDto[]> {
    return this.employeeService.listRoles();
  }

  toggleUserStatus(id: string): Promise<PublicUser | null> {
    return this.employeeService.toggleUserStatus(id);
  }

  login(data: LoginUserDto, remoteIp?: string): Promise<LoginResult> {
    return this.sessionService.login(data, remoteIp);
  }

  verifyMfaLogin(
    challengeToken: string,
    code: string,
  ): Promise<{ user: SessionUser; token: string; refreshToken: string }> {
    return this.sessionService.verifyMfaLogin(challengeToken, code);
  }

  refreshSession(
    refreshToken: string,
  ): Promise<{ user: SessionUser; token: string; refreshToken: string }> {
    return this.sessionService.refreshSession(refreshToken);
  }

  revokeSession(refreshToken?: string | null): Promise<void> {
    return this.sessionService.revokeSession(refreshToken);
  }

  verifyEmail(email: string, code: string): Promise<SessionUser> {
    return this.emailVerificationService.verifyEmail(email, code);
  }

  resendVerificationEmail(userId: string, requestHost?: string): Promise<void> {
    return this.emailVerificationService.resendVerificationEmail(userId, requestHost);
  }
}
