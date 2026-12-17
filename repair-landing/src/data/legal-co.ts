// Textos legales de Colombia. Fuente: borrador de políticas legales de
// RepairOps (Parte A). Solo se publican en la versión CO de la landing.
// Los datos entre corchetes [POR COMPLETAR] son pendientes reales: no se
// rellenan sin confirmación de INNOVAL TECH S.A.S.

export interface LegalSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface LegalPage {
  slug: string;
  title: string;
  description: string;
  intro: string;
  sections: LegalSection[];
}

const RESPONSABLE =
  "INNOVAL TECH S.A.S., NIT 902134980-0, domicilio Calle 6 A 88 D 60, Torre 11, Piso 4, Apartamento 2, barrio El Tintal, Bogotá D.C., correo de contacto para datos personales dev.innovaltech@gmail.com, teléfono 3057368295.";

export const legalPagesCo: LegalPage[] = [
  {
    slug: "privacidad",
    title: "Política de tratamiento de datos personales",
    description:
      "Política de tratamiento de datos personales de INNOVAL TECH S.A.S. para RepairOps en Colombia, conforme a la Ley 1581 de 2012.",
    intro: RESPONSABLE,
    sections: [
      {
        heading: "1. Responsable del tratamiento",
        paragraphs: [
          `${RESPONSABLE} Área encargada de peticiones, consultas y reclamos: [POR COMPLETAR: nombre del área o persona].`,
        ],
      },
      {
        heading: "2. Alcance y roles",
        paragraphs: [
          "Esta política aplica a los datos personales que INNOVAL TECH S.A.S. trata como responsable: cuentas de talleres clientes, sus administradores y usuarios, facturación, soporte y seguridad. Cuando un taller carga datos de sus propios clientes finales en RepairOps, el taller es el responsable de esos datos e INNOVAL TECH S.A.S. actúa como encargado, tratándolos solo por instrucción del taller para prestar el servicio, conforme al anexo de encargado del contrato.",
        ],
      },
      {
        heading: "3. Datos tratados y finalidades",
        paragraphs: [],
        bullets: [
          "Crear y administrar la cuenta, autenticar usuarios y enviar códigos de verificación.",
          "Prestar el servicio contratado, dar soporte, mantener la seguridad y prevenir fraude y abuso.",
          "Cobrar la suscripción y paquetes adicionales por medio de Wompi, emitir documentos de cobro y cumplir obligaciones tributarias y contables.",
          "Enviar comunicaciones transaccionales del servicio. Las comunicaciones comerciales solo se enviarán con autorización separada y podrán rechazarse en cualquier momento.",
          "Cumplir obligaciones legales y atender requerimientos de autoridades competentes.",
          "No se tratarán datos sensibles ni datos de menores de edad como parte del servicio. Responder preguntas sobre datos sensibles, cuando excepcionalmente se pidan, es facultativo.",
        ],
      },
      {
        heading: "4. Autorización",
        paragraphs: [
          "El tratamiento requiere autorización previa, expresa e informada del titular, obtenida por un medio que pueda consultarse después, salvo las excepciones de ley. El silencio nunca equivale a autorización. Se conservará prueba de la autorización con fecha, hora y versión de la política aceptada.",
        ],
      },
      {
        heading: "5. Derechos del titular",
        paragraphs: [
          "El titular puede conocer, actualizar y rectificar sus datos; solicitar prueba de la autorización; ser informado sobre el uso dado a sus datos; presentar quejas ante la Superintendencia de Industria y Comercio (SIC); revocar la autorización o solicitar la supresión cuando proceda; y acceder gratuitamente a sus datos tratados.",
        ],
      },
      {
        heading: "6. Procedimiento para ejercer derechos",
        paragraphs: [
          "Las consultas y reclamos se presentan al correo dev.innovaltech@gmail.com indicando nombre, identificación, descripción de la solicitud y datos de contacto. Las consultas se atenderán en máximo diez (10) días hábiles y los reclamos en máximo quince (15) días hábiles, con las prórrogas que permite la ley, informando al titular el motivo y la nueva fecha. Si el reclamo es sobre datos de un cliente final cargado por un taller, se remitirá al taller responsable y se le apoyará como encargado.",
        ],
      },
      {
        heading: "7. Encargados y transmisión a terceros",
        paragraphs: [
          "Para prestar el servicio se usan encargados como el procesador de pagos Wompi, el proveedor de mensajería WhatsApp Business de Meta cuando el taller lo activa, el proveedor de correo transaccional y el proveedor de infraestructura y seguridad. [POR COMPLETAR: lista vigente de encargados y subencargados con país de tratamiento.] Los datos no se venden. Solo se comparten cuando es necesario para el servicio, con autorización del titular o por obligación legal. Si hay transmisión internacional, se hará conforme a la Ley 1581 y a las decisiones de la SIC sobre países con nivel adecuado o con las garantías que exija la ley.",
        ],
      },
      {
        heading: "8. Seguridad y conservación",
        paragraphs: [
          "Se aplican medidas técnicas, humanas y administrativas razonables: cifrado en tránsito, control de acceso por roles, registros de auditoría y copias de respaldo. Los datos se conservan mientras dure la relación contractual y los plazos legales tributarios y contables; después se suprimen o anonimizan. El período de vigencia de las bases de datos es [POR COMPLETAR: definir por base]. Esta política rige desde el [POR COMPLETAR: fecha] y sus cambios se publicarán en esta misma página indicando la fecha de actualización.",
        ],
      },
      {
        heading: "Aviso de privacidad para formularios",
        paragraphs: [
          "INNOVAL TECH S.A.S., NIT 902134980-0, tratará sus datos para crear y administrar su cuenta, prestar el servicio RepairOps, cobrar la suscripción y dar soporte. Usted puede conocer, actualizar, rectificar y suprimir sus datos y revocar la autorización escribiendo a dev.innovaltech@gmail.com.",
        ],
      },
    ],
  },
  {
    slug: "terminos",
    title: "Términos y condiciones del servicio",
    description:
      "Términos y condiciones de RepairOps en Colombia: planes, pago por Wompi, retracto, reversión del pago y peticiones, quejas y reclamos.",
    intro: RESPONSABLE,
    sections: [
      {
        heading: "1. Proveedor y objeto",
        paragraphs: [
          "INNOVAL TECH S.A.S., NIT 902134980-0, dirección de notificación Calle 6 A 88 D 60, Torre 11, Piso 4, Apartamento 2, barrio El Tintal, Bogotá D.C., teléfono 3057368295, correo dev.innovaltech@gmail.com, ofrece RepairOps, un software como servicio para talleres de reparación que incluye gestión de órdenes, clientes, inventario, punto de venta y comunicaciones, según el plan contratado. Estas condiciones generales están publicadas de forma permanente y pueden consultarse, imprimirse y descargarse antes y después de contratar.",
        ],
      },
      {
        heading: "2. Cuenta y uso aceptable",
        paragraphs: [
          "El taller es responsable de sus usuarios, contraseñas y de la veracidad de los datos que carga, incluida la autorización de sus clientes finales. Está prohibido usar el servicio para actividades ilícitas, enviar mensajes no autorizados o spam por WhatsApp, vulnerar la seguridad o afectar a otros clientes. El incumplimiento grave puede suspender la cuenta, previo aviso cuando sea posible.",
        ],
      },
      {
        heading: "3. Precio, pago y renovación",
        paragraphs: [
          "El precio total del plan, con impuestos incluidos o discriminados según se muestre antes de pagar, la periodicidad, los cargos adicionales y la fecha de cobro se informan en la página de planes y en el resumen previo al pago. El cobro se realiza por Wompi con los medios allí disponibles. Si el plan es de renovación automática, se informará de forma clara antes de contratar y el taller podrá cancelar la renovación desde su cuenta en cualquier momento; la cancelación evita cobros futuros y el servicio continúa hasta el fin del período ya pagado, salvo retracto o reversión que proceda por ley.",
        ],
      },
      {
        heading: "4. Prueba gratuita y cambios de plan",
        paragraphs: [
          "Si se ofrece prueba gratuita, su duración y condiciones se informan al registrarse y no se cobrará sin aceptación expresa de un plan pago. Los cambios de precio se avisarán con antelación razonable por correo y dentro de la aplicación, y aplicarán desde el siguiente período; quien no los acepte podrá cancelar antes de que rijan.",
        ],
      },
      {
        heading: "5. Disponibilidad, soporte y responsabilidad",
        paragraphs: [
          "Se harán esfuerzos razonables por mantener el servicio disponible y seguro, sin garantizar operación ininterrumpida. El soporte se presta por [POR COMPLETAR: canales y horarios]. Ninguna cláusula de estos términos limita los derechos irrenunciables del consumidor ni excluye la responsabilidad que la ley no permite excluir. El taller debe mantener copias de la información crítica de su negocio y puede exportar sus datos desde la aplicación.",
        ],
      },
      {
        heading: "6. Datos, propiedad y terminación",
        paragraphs: [
          "Los datos cargados por el taller son del taller. Al terminar el contrato, el taller podrá exportarlos durante [POR COMPLETAR: plazo, por ejemplo 30 días] y después se eliminarán conforme a la política de datos y a los plazos legales. La marca y el software de RepairOps pertenecen a INNOVAL TECH S.A.S.",
        ],
      },
      {
        heading: "7. Retracto, reversión del pago y reembolsos",
        paragraphs: [
          "Cuando la contratación se haga por medios no tradicionales o a distancia y proceda el derecho de retracto del artículo 47 de la Ley 1480 de 2011, el consumidor podrá ejercerlo dentro de los cinco (5) días hábiles siguientes a la celebración del contrato, escribiendo a dev.innovaltech@gmail.com. Si procede, se resolverá el contrato y se reintegrará el dinero pagado sin descuentos, en el plazo legal, por el mismo medio de pago cuando sea posible. Se aplican las excepciones del artículo 47, entre ellas los servicios cuya prestación ya comenzó con acuerdo del consumidor; [DECISIÓN POR CONFIRMAR: si RepairOps reconocerá el retracto aunque el servicio ya haya comenzado dentro de los 5 días, como gesto comercial más favorable, debe decirse expresamente y cumplirse].",
          "La reversión del pago del artículo 51 procede, entre otros casos, por fraude, operación no solicitada, servicio no prestado o servicio que no corresponde a lo contratado o es defectuoso, siguiendo el procedimiento del Decreto 587 de 2016 ante el emisor del instrumento de pago y notificando a INNOVAL TECH S.A.S. Fuera de retracto y reversión, la cancelación de la suscripción detiene cobros futuros sin reembolso del período ya iniciado, salvo falla imputable a RepairOps o norma en contrario.",
        ],
      },
      {
        heading: "8. Peticiones, quejas y reclamos",
        paragraphs: [
          "Canal de atención: dev.innovaltech@gmail.com, teléfono 3057368295. También puede acudir a la Superintendencia de Industria y Comercio. [POR COMPLETAR: enlace oficial a la SIC que exige el comercio electrónico.]",
        ],
      },
    ],
  },
  {
    slug: "cookies",
    title: "Política de cookies",
    description:
      "Política de cookies de RepairOps en Colombia: cookies necesarias, de preferencias, analítica y publicidad.",
    intro: RESPONSABLE,
    sections: [
      {
        heading: "Qué cookies usamos",
        paragraphs: [
          "RepairOps usa cookies estrictamente necesarias para iniciar sesión, mantener la seguridad y recordar preferencias básicas. Esas cookies no se usan para publicidad. [POR COMPLETAR solo si aplica: También usamos cookies de analítica o publicidad de [proveedores] para medir el uso del sitio y mostrar anuncios. Esas cookies solo se activan si usted las acepta en el banner; puede rechazarlas o cambiar su decisión en [enlace de configuración] y eliminarlas desde su navegador.]",
        ],
        bullets: [
          "Necesarias: sesión, seguridad y funcionamiento. Se informan; no se pueden desactivar sin afectar el servicio.",
          "Preferencias: idioma y ajustes de interfaz. Se informan.",
          "Analítica: medir visitas y uso. Autorización previa en el banner.",
          "Publicidad: anuncios y remarketing. Autorización previa en el banner.",
        ],
      },
      {
        heading: "Inventario de cookies",
        paragraphs: [
          "[POR COMPLETAR: inventario real de cookies con nombre, proveedor, finalidad y duración, verificado en el navegador.] Si no se usa analítica ni publicidad, esta política debe decirlo expresamente y no se necesita banner de aceptación, solo el enlace informativo.",
        ],
      },
    ],
  },
];
