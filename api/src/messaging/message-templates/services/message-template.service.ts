import { singleton } from "tsyringe";
import { MessageTemplateDao } from "../daos/message-template.dao.js";
import { MessageTemplate } from "../entities/message-template.entity.js";

// Solo los campos que el cliente puede fijar: tenantId/id/publicId quedan
// fuera del tipo y del payload, y la clave no se edita (OWASP A1).
type CreatePayload = Pick<MessageTemplate, "key" | "text" | "description">;
type UpdatePayload = Partial<Pick<MessageTemplate, "text" | "description">>;

@singleton()
export class MessageTemplateService {
  constructor(private dao: MessageTemplateDao) {}

  async getAll(): Promise<MessageTemplate[]> {
    return this.dao.findAllOrdered();
  }

  async getByKey(key: string): Promise<MessageTemplate | null> {
    return this.dao.findByKey(key);
  }

  async create(data: CreatePayload): Promise<MessageTemplate> {
    return this.dao.create({
      key: data.key,
      text: data.text,
      ...(data.description !== undefined && { description: data.description }),
    });
  }

  async update(id: string, data: UpdatePayload): Promise<MessageTemplate | null> {
    return this.dao.update(id, {
      ...(data.text !== undefined && { text: data.text }),
      ...(data.description !== undefined && { description: data.description }),
    });
  }

  async delete(id: string): Promise<boolean> {
    return this.dao.delete(id);
  }
}
