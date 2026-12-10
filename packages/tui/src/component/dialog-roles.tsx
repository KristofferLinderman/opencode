import type { AgentInfo } from "@opencode/client"
import { createMemo } from "solid-js"
import { useClient } from "../context/client"
import { useData } from "../context/data"
import { useLocation } from "../context/location"
import { DialogSelect } from "../ui/dialog-select"
import { useDialog } from "../ui/dialog"
import { useToast } from "../ui/toast"
import { DialogConnectedModels } from "./dialog-model"

// Picks the model each agent runs on (title, summary, subagents, ...). Saved as `agents.<id>.model` in the global
// config, so it applies everywhere unless a project config sets that agent's model too.
export function DialogRoles() {
  const client = useClient()
  const data = useData()
  const location = useLocation()
  const dialog = useDialog()
  const toast = useToast()

  const options = createMemo(() =>
    (data.location.agent.list(location.ref) ?? [])
      .map((agent) => ({
        value: agent.id,
        title: agent.name || agent.id,
        description: agent.model ? `${agent.model.providerID}/${agent.model.id}` : "default",
        category: category(agent),
        model: agent.model,
      }))
      .toSorted((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.title.localeCompare(b.title)),
  )

  function save(agentID: string, model: string | null) {
    return client.api.experimental.config
      .update({ agents: { [agentID]: { model } } })
      .then(() => dialog.replace(() => <DialogRoles />), toast.error)
  }

  return (
    <DialogSelect
      title="Agent models"
      searchInTitle
      titlePlaceholder="Search agents"
      options={options()}
      actions={[
        {
          command: "roles.dialog.reset",
          title: "reset to default",
          disabled: (option) => !option?.description || option.description === "default",
          onTrigger: (option) => void save(option.value, null),
        },
      ]}
      onSelect={(option) => {
        const current = options().find((item) => item.value === option.value)?.model
        dialog.replace(() => (
          <DialogConnectedModels
            title={`Model for ${option.title}`}
            current={current ? { providerID: current.providerID, modelID: current.id } : undefined}
            onSelect={(providerID, modelID) => void save(option.value, `${providerID}/${modelID}`)}
            onConnect={() => dialog.replace(() => <DialogRoles />)}
          />
        ))
      }}
    />
  )
}

const order = ["Primary", "Subagents", "Internal"]

function category(agent: AgentInfo) {
  if (agent.hidden) return "Internal"
  if (agent.mode === "subagent") return "Subagents"
  return "Primary"
}
