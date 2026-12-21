import { Button, Flex, Modal } from "antd";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import cs from "./index.module.css";
import { persistentSignal } from "libs/ui/react/utils/PersistentSignal";

const WelcomeStateSchema = z.object({
  welcomeShown: z.boolean().default(false),
  // Kept for backwards compatibility with profiles created by upstream builds.
  alreadyReviewed: z.boolean().optional(),
  lastReviewPrompt: z.number().nullish(),
});

type WelcomeState = z.infer<typeof WelcomeStateSchema>;
const DEFAULT_STATE = WelcomeStateSchema.parse({});

const WelcomeState = await persistentSignal("welcomeModal", DEFAULT_STATE, WelcomeStateSchema);

export const WelcomeModal = () => {
  const state = WelcomeState.value;
  const isNewUser = !state.welcomeShown;
  const { t } = useTranslation();

  return (
    <Modal
      className={cs.welcome}
      open={isNewUser}
      centered
      closable={false}
      title={t("welcome.title")}
      footer={
        <Flex justify="flex-end" gap="1rem">
          <Button
            type="primary"
            onClick={() => {
              WelcomeState.value = { ...WelcomeState.value, welcomeShown: true };
            }}
          >
            {t("welcome.ok")}
          </Button>
        </Flex>
      }
    >
      <p>{t("welcome.message")}</p>
      <br />
      <p>{t("aevora.upstream_notice")}</p>
      <br />
    </Modal>
  );
};
