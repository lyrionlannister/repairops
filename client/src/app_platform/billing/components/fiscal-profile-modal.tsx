import type { FC } from "react";
import { Alert } from "@ui/alert/alert";
import { Loader } from "@ui/loader/loader";
import { Modal } from "@ui/modal/modal";
import { useToast } from "@common/hooks/use-toast";
import { useFiscalProfile } from "../hooks/use-fiscal-profile";
import { FiscalProfileForm } from "./fiscal-profile-form";
import type { FiscalProfileModalProps } from "../props/fiscal-profile-modal-props";

export const FiscalProfileModal: FC<FiscalProfileModalProps> = ({ isOpen, country, onClose }) => {
  const { showToast } = useToast();
  const profile = useFiscalProfile(isOpen, country, () => {
    showToast({ title: "Perfil guardado, vuelve a intentar la compra", variant: "success" });
    onClose();
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      label="Datos de facturación"
      className="m-4 max-h-[90dvh] max-w-lg overflow-y-auto"
    >
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="pr-12">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Datos de facturación
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Los usamos para emitir tus facturas. Son necesarios antes de cobrar.
          </p>
        </div>
        {profile.error && (
          <Alert variant="error" title="No se pudo guardar" message={profile.error} />
        )}
        {profile.loading ? (
          <div className="flex justify-center py-8">
            <Loader />
          </div>
        ) : (
          <FiscalProfileForm
            country={country}
            form={profile.form}
            errors={profile.errors}
            saving={profile.saving}
            onChange={profile.change}
            onSubmit={profile.save}
          />
        )}
      </div>
    </Modal>
  );
};
