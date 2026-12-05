import { CommandManager, createSlashCommandPayloads, } from "../manager";
import { resolveCommandModules } from "./commandResolver";
import { loadModules } from "./moduleLoader";
export * from "./commandResolver";
export * from "./eventLoader";
export * from "./eventResolver";
export * from "./moduleLoader";
async function loadCommandBatch(config, logger, cacheBustSince) {
    const imported = await loadModules({
        directory: config.directory,
        recursive: config.recursive ?? true,
        logger,
        /*
         * `_group` is command-directory metadata. Other underscore-prefixed
         * files remain private.
         */
        allowedPrivateFileStems: ["_group"],
        cacheBustSince,
    });
    const resolved = resolveCommandModules(imported.successful);
    const failed = [...imported.failed, ...resolved.failed];
    for (const skipped of resolved.skipped) {
        logger.warn(`Skipped ${skipped.file}: ${skipped.reason}`);
    }
    for (const failure of resolved.failed) {
        logger.error(`Failed to resolve ${failure.file}: ${failure.error}`);
    }
    const slashCommandPayloads = createSlashCommandPayloads(resolved.routes);
    const groupCount = new Set(resolved.routes.flatMap((route) => route.path
        .slice(0, -1)
        .map((_, index) => route.path.slice(0, index + 1).join(" ")))).size;
    return {
        routes: resolved.routes,
        result: {
            slashCommandPayloads,
            restPayloads: slashCommandPayloads,
            diagnostics: {
                loadedCount: resolved.routes.length,
                groupCount,
                skippedCount: resolved.skipped.length,
                failedCount: failed.length,
                skipped: resolved.skipped,
                failed,
            },
        },
    };
}
/**
 * Discovers command modules and registers their canonical routes.
 */
export async function loadCommands(config) {
    const logger = config.logger ?? console;
    const manager = new CommandManager(config);
    const loadedAt = Date.now();
    const initial = await loadCommandBatch(config, logger);
    manager.registerCommandRoutes(initial.routes);
    return {
        manager,
        ...initial.result,
        async reload() {
            const next = await loadCommandBatch(config, logger, loadedAt);
            if (next.result.diagnostics.failedCount > 0) {
                throw new Error(`Command reload aborted: ${next.result.diagnostics.failedCount} modules failed to load.`);
            }
            manager.replaceCommandRoutes(next.routes);
            return next.result;
        },
    };
}
//# sourceMappingURL=index.js.map