"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { toast } from "./layout/Toast";
import { exportAllScenarios } from "@/lib/actions";

export function ExportAllButton() {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    async function handleExport() {
        setLoading(true);
        setError("");
        try {
            const result = await exportAllScenarios();
            
            if (result.success && result.data) {
                const jsonStr = JSON.stringify(result.data, null, 2);
                const blob = new Blob([jsonStr], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                
                const a = document.createElement("a");
                a.href = url;
                a.download = `data_center_tool_backup_${new Date().toISOString().split("T")[0]}.json`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            } else {
                const message = result.success ? "No data returned" : result.error;
                setError(message);
                toast(message);
            }
        } catch {
            setError("Export failed. Check your connection and retry.");
            toast("Export failed");
        } finally {
            setLoading(false);
        }
    }

    return (
        <><Button className="w-full"
            variant="outline"
            onClick={handleExport}
            disabled={loading}
        >
            <Download aria-hidden />
            {loading ? "Exporting…" : "Export all data"}
        </Button>
        {error && <p role="alert" className="mt-2 text-destructive">{error}</p>}</>
    );
}
