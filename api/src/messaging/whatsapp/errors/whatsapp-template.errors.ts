import { BusinessError } from "../../../core/http/business-error.js";

export class WhatsappTemplateConflictError extends BusinessError {
  constructor(message: string) {
    super(message, 409);
  }
}

export class WhatsappTemplateInvalidError extends BusinessError {
  constructor(errors: string[]) {
    super(errors.join(". "), 400);
  }
}

export class WhatsappTemplateReadOnlyError extends BusinessError {
  constructor() {
    super(
      "Las plantillas de envío de la cuenta de la plataforma las administra la plataforma. Conecta tu propia cuenta para crear las tuyas.",
      403,
    );
  }
}

export class WhatsappTemplateAppIdMissingError extends BusinessError {
  constructor() {
    super("Falta el App ID de la cuenta de WhatsApp: agrégalo para subir archivos de ejemplo", 400);
  }
}
