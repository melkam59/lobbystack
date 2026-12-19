import { LivePhoneNumberSettingsSurface } from "@/components/live-phone-number-settings-surface";
import { OwnPhoneLine } from "@/components/own-phone-line";

export default async function AgentPhoneNumberPage({ params }: { params: Promise<{ agentId: string }> }) {
  const { agentId } = await params;
  return (
    <div className="flex flex-col gap-6">
      <LivePhoneNumberSettingsSurface agentId={agentId} />
      <OwnPhoneLine agentId={agentId} />
    </div>
  );
}
