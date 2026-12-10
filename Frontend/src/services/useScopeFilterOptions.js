import { useEffect, useState } from "react";
import { loadAnalyticsScopeOptions } from "./analyticsService";

const EMPTY_OPTIONS = { branches: [], teams: [], employees: [] };

export const useScopeFilterOptions = (role) => {
    const [options, setOptions] = useState(EMPTY_OPTIONS);

    useEffect(() => {
        if (!role) return;
        let cancelled = false;

        loadAnalyticsScopeOptions(role)
            .then((res) => {
                if (!cancelled) {
                    setOptions(res);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setOptions(EMPTY_OPTIONS);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [role]);

    return options;
};
