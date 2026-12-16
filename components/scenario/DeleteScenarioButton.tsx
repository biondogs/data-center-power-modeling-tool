"use client";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deleteScenario } from "@/lib/actions";
import { Editor } from "./Editor";

export function DeleteScenarioButton({
  scenarioId,
  scenarioName,
  isBase,
  onDelete,
}: {
  scenarioId: string;
  scenarioName: string;
  isBase?: boolean;
  onDelete?: () => void;
}) {
  return (
    <Editor
      title={`Delete ${scenarioName}?`}
      description="All sites, deployments, profiles and actuals will be permanently removed."
      trigger={
        <Button variant="ghost" size="icon" title="Delete scenario" aria-label={`Delete ${scenarioName}`}>
          <Trash2 />
        </Button>
      }
      save={() => deleteScenario(scenarioId)}
      done={onDelete}
      destructive
      submit="Delete scenario"
    >
      {isBase && <p>This is a baseline scenario.</p>}
    </Editor>
  );
}
