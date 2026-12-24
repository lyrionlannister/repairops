import type { Request, Response } from "express";
import { plainToInstance, type ClassConstructor } from "class-transformer";
import { validate } from "class-validator";
import { flattenValidationErrors } from "../../../core/common/utils/validation-errors.js";
import { sendError } from "../../../core/http/error-response.js";
import { WhatsappGraphApiError } from "../clients/graph-http.js";
import type { TemplateHeaderFile } from "../services/whatsapp-template-media.service.js";

export async function validBody<T extends object>(dtoClass: ClassConstructor<T>, req: Request, res: Response): Promise<T | null> {
  const dto = plainToInstance(dtoClass, req.body);
  const errors = await validate(dto, { whitelist: true });
  if (errors.length === 0) return dto;
  res.status(400).json({ error: flattenValidationErrors(errors) });
  return null;
}

export const sendTemplateError = (res: Response, error: unknown): void =>
  sendError(res, error, error instanceof WhatsappGraphApiError ? 400 : 500);

function decodedFileName(raw: string | undefined): string {
  try {
    return raw ? decodeURIComponent(raw) : "archivo";
  } catch {
    return "archivo";
  }
}

export function headerFileOf(req: Request): TemplateHeaderFile | null {
  if (!Buffer.isBuffer(req.body)) return null;
  const fileName = decodedFileName(req.header("x-file-name"));
  return {
    body: req.body,
    mimeType: (req.header("content-type") ?? "").split(";")[0]?.trim() ?? "",
    fileName: fileName.slice(0, 200),
  };
}
