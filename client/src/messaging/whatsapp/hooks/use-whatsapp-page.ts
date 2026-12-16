import { useEffect, useState } from "react";
import { usePermissions } from "@common/hooks/use-permissions";
import { useCurrentUser } from "@common/hooks/use-current-user";
import { useWhatsappAccount } from "./use-whatsapp-account";
import { useWhatsappPackages } from "../../../app_platform/billing/hooks/use-whatsapp-packages";
import { EMPTY_CONNECT_FORM } from "../utils/format";

export const useWhatsappPage = () => {
  const { can } = usePermissions();
  const currentUser = useCurrentUser();
  const { account, loading: accountLoading, fetchStatus, connecting, connectAccount } = useWhatsappAccount();
  const [isConnectOpen, setIsConnectOpen] = useState(false);
  const [connectForm, setConnectForm] = useState(EMPTY_CONNECT_FORM);
  const whatsappPackages = useWhatsappPackages();

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const openConnect = () => {
    setConnectForm(EMPTY_CONNECT_FORM);
    setIsConnectOpen(true);
  };

  const submitConnect = async (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (await connectAccount(connectForm)) {
      setIsConnectOpen(false);
      setConnectForm(EMPTY_CONNECT_FORM);
    }
  };

  return {
    account,
    accountLoading,
    whatsappPackages,
    ownAccount: account?.ownedByPlatform === false,
    // El admin de plataforma no conecta una cuenta propia: la cuenta compartida ya es la de la plataforma.
    canConnect: can("whatsapp.manage") && !currentUser?.isPlatformAdmin,
    isConnectOpen,
    connectForm,
    connecting,
    setConnectForm,
    openConnect,
    closeConnect: () => setIsConnectOpen(false),
    submitConnect,
  };
};
