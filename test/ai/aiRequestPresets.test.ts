import { describe, expect, it } from 'bun:test';
import { listAiRequestPresets, resolveAiRequestConfig } from '../../src/ai/aiRequestSelectors.js';

describe('AI request preset helpers', () => {
    it.each(['none', 'medium'] as const)('validates explicit GPT-6.1 Terra requests at %s effort', (reasoningEffort) => {
        const config = resolveAiRequestConfig({
            preset: 'analysis',
            model: 'openai:gpt-6.1-terra',
            reasoningEffort,
            temperature: 0.4,
            maxOutputTokens: 200_000,
            preferSnapshot: true
        });

        expect(config.provider).toBe('openai');
        expect(config.modelKey).toBe('openai:gpt-6.1-terra');
        expect(config.modelId).toBe('gpt-6.1-terra');
        expect(config.reasoningEffort).toBe(reasoningEffort);
        expect(config.temperature).toBe(reasoningEffort === 'none' ? 0.4 : null);
        expect(config.maxOutputTokens).toBe(128_000);
        expect(config.warnings.some((warning) => warning.includes('not found'))).toBe(false);
    });

    it.each(['claude-haiku-4-5', 'claude-haiku-4-5-20251001'])(
        'upgrades legacy %s title requests without manual thinking or temperature',
        (model) => {
            const config = resolveAiRequestConfig({ preset: 'titleGeneration', model, temperature: 0.3 });
            expect(config.modelKey).toBe('anthropic:claude-haiku-5-5');
            expect(config.anthropicThinkingBudgetTokens).toBeNull();
            expect(config.temperature).toBeNull();
            expect(config.warnings.some((warning) => warning.includes('automatically upgraded'))).toBe(true);
        }
    );

    it('resolves openai agent chat defaults from the shared preset catalog', () => {
        const config = resolveAiRequestConfig({
            preset: 'agentChat',
            provider: 'openai'
        });

        expect(config.provider).toBe('openai');
        expect(config.modelKey).toBe('openai:gpt-6.2-sol');
        expect(config.inferenceProfileKey).toBe('reasoning_high');
        expect(config.reasoningEffort).toBe('high');
        expect(config.maxOutputTokens).toBe(8_000);
        expect(config.useToolCalling).toBe(true);
        expect(config.parallelToolCalls).toBe(true);
        expect(config.toolChoice).toBe('auto');
        expect(config.warnings).toEqual([]);
    });

    it('resolves the OpenAI web search default with built-in search enabled', () => {
        const config = resolveAiRequestConfig({ preset: 'webSearch', provider: 'openai' });

        expect(config.modelKey).toBe('openai:gpt-6.2-sol');
        expect(config.reasoningEffort).toBe('medium');
        expect(config.useBuiltInWebSearch).toBe(true);
        expect(config.warnings).toEqual([]);
    });

    it('caps requested output tokens to the model maximum', () => {
        const config = resolveAiRequestConfig({
            preset: 'titleGeneration',
            provider: 'openai',
            maxOutputTokens: 200_000
        });

        expect(config.modelKey).toBe('openai:gpt-6-luna');
        expect(config.inferenceProfileKey).toBe('reasoning_none');
        expect(config.requestedMaxOutputTokens).toBe(200_000);
        expect(config.maxOutputTokens).toBe(128_000);
        expect(config.warnings.some((warning) => warning.includes('capped'))).toBe(true);
    });

    it('automatically upgrades legacy Anthropic overrides before applying inference defaults', () => {
        const config = resolveAiRequestConfig({
            preset: 'analysis',
            model: 'anthropic:claude-sonnet-4-6'
        });

        expect(config.provider).toBe('anthropic');
        expect(config.modelKey).toBe('anthropic:claude-sonnet-5-5');
        expect(config.inferenceProfileKey).toBe('reasoning_medium');
        expect(config.reasoningEffort).toBeNull();
        expect(config.anthropicThinkingBudgetTokens).toBeNull();
        expect(config.warnings.some((warning) => warning.includes('was automatically upgraded'))).toBe(true);
    });

    it.each([
        ['claude-opus-5', 'anthropic:claude-opus-5-5'],
        ['claude-opus-4-5', 'anthropic:claude-opus-5-5'],
        ['claude-sonnet-4-5', 'anthropic:claude-sonnet-5-5']
    ])('upgrades explicit legacy %s requests to %s', (model, expectedModelKey) => {
        const config = resolveAiRequestConfig({ preset: 'analysis', model, maxOutputTokens: 100_000 });

        expect(config.provider).toBe('anthropic');
        expect(config.modelKey).toBe(expectedModelKey);
        expect(config.requestedMaxOutputTokens).toBe(100_000);
        expect(config.maxOutputTokens).toBe(100_000);
        expect(config.warnings.some((warning) => warning.includes('was automatically upgraded'))).toBe(true);
    });

    it.each([
        'gpt-4.1',
        'gpt-4.1-2025-04-14',
        'gpt-4.1-mini',
        'gpt-4.1-mini-2025-04-14',
        'gpt-4o',
        'gpt-4o-2024-08-06',
        'gpt-4o-2024-11-20',
        'gpt-4o-mini',
        'gpt-4o-mini-2024-07-18'
    ])('upgrades deprecated %s before snapshot selection', (model) => {
        const config = resolveAiRequestConfig({ preset: 'analysis', model, preferSnapshot: true });

        expect(config.modelKey).toBe('openai:gpt-6-luna');
        expect(config.modelId).toBe('gpt-6-luna');
        expect(config.warnings.some((warning) => warning.includes('was automatically upgraded'))).toBe(true);
    });

    it.each([
        ['gpt-5.5-cyber-preview', 'gpt-5.6-cyber'],
        ['gpt-image-1-mini', 'gpt-image-2.6-flare'],
        ['gpt-image-1.5', 'gpt-image-2.6-sunburst'],
        ['gpt-image-1.5-2025-12-16', 'gpt-image-2.6-sunburst'],
        ['chatgpt-image-latest', 'gpt-image-2.6-sunburst']
    ])('routes deprecated %s to the documented same-provider replacement', (model, replacement) => {
        const config = resolveAiRequestConfig({ preset: 'analysis', model, preferSnapshot: true });

        expect(config.catalogEntry?.status).toBe('specialized');
        expect(config.modelId).toBe(replacement);
        expect(config.warnings.some((warning) => warning.includes('was automatically upgraded'))).toBe(true);
    });

    it.each(['gpt-5-pro', 'gpt-5-pro-2025-10-06', 'o3-pro', 'o3-pro-2025-06-10'])('routes deprecated %s to GPT-6.1 Sol', (model) => {
        const config = resolveAiRequestConfig({ preset: 'analysis', model, preferSnapshot: true });

        expect(config.modelId).toBe('gpt-6.1-sol');
        expect(config.warnings.some((warning) => warning.includes('(deprecated) was automatically upgraded'))).toBe(true);
    });

    it.each([
        ['gpt-daybreak-blue-latest', 'gpt-5.6-sol'],
        ['daybreak-blue-latest', 'gpt-5.6-sol'],
        ['gpt-daybreak-red-latest', 'gpt-5.6-cyber'],
        ['daybreak-red-latest', 'gpt-5.6-cyber']
    ])('upgrades deprecated %s without changing the documented underlying model', (model, replacement) => {
        const config = resolveAiRequestConfig({ preset: 'agentChat', model, preferSnapshot: true });

        expect(config.modelId).toBe(replacement);
        expect(config.warnings.some((warning) => warning.includes('(deprecated) was automatically upgraded'))).toBe(true);
    });

    it.each([
        ['gpt-4.1-nano', 'gpt-5.6-luna'],
        ['gpt-4.1-nano-2025-04-14', 'gpt-5.6-luna'],
        ['o1', 'gpt-5.6-sol'],
        ['o1-2024-12-17', 'gpt-5.6-sol'],
        ['o3-mini', 'gpt-5.6-sol'],
        ['o3-mini-2025-01-31', 'gpt-5.6-sol'],
        ['o4-mini', 'gpt-5.6-terra'],
        ['o4-mini-2025-04-16', 'gpt-5.6-terra'],
        ['gpt-4o-2024-05-13', 'gpt-5.6-sol']
    ])('upgrades retired %s to %s before snapshot selection', (model, expectedModelId) => {
        const config = resolveAiRequestConfig({ preset: 'analysis', model, preferSnapshot: true });
        expect(config.provider).toBe('openai');
        expect(config.modelId).toBe(expectedModelId);
        expect(config.warnings.some((warning) => warning.includes('(retired) was automatically upgraded'))).toBe(true);
    });

    it('upgrades retired GPT-5.4 Cyber requests to the current same-provider replacement', () => {
        const config = resolveAiRequestConfig({ preset: 'agentChat', model: 'gpt-5.4-cyber' });

        expect(config.provider).toBe('openai');
        expect(config.modelKey).toBe('openai:gpt-5.6-cyber');
        expect(config.modelId).toBe('gpt-5.6-cyber');
        expect(config.warnings).toContain(
            'Outdated model "openai:gpt-5.4-cyber" (retired) was automatically upgraded: openai:gpt-5.4-cyber -> openai:gpt-5.6-cyber.'
        );
    });

    it('supports explicit adaptive-only Anthropic reasoning models without adding legacy thinking budgets', () => {
        const config = resolveAiRequestConfig({
            preset: 'agentChat',
            model: 'anthropic:claude-fable-5-1'
        });

        expect(config.provider).toBe('anthropic');
        expect(config.modelKey).toBe('anthropic:claude-fable-5-2');
        expect(config.inferenceProfileKey).toBe('reasoning_high');
        expect(config.anthropicThinkingBudgetTokens).toBeNull();
        expect(config.warnings.some((warning) => warning.includes('does not advertise extended-thinking support'))).toBe(false);
    });

    it('uses Claude Opus 5.5 as the cost-gated Anthropic reasoning default', () => {
        const config = resolveAiRequestConfig({
            preset: 'agentChat',
            provider: 'anthropic'
        });

        expect(config.provider).toBe('anthropic');
        expect(config.modelKey).toBe('anthropic:claude-opus-5-5');
        expect(config.inferenceProfileKey).toBe('reasoning_high');
        expect(config.anthropicThinkingBudgetTokens).toBeNull();
        expect(config.temperature).toBeNull();
    });

    it('uses the Anthropic Sonnet 5.5 balanced default without legacy thinking budgets', () => {
        const config = resolveAiRequestConfig({
            preset: 'analysis',
            provider: 'anthropic'
        });

        expect(config.provider).toBe('anthropic');
        expect(config.modelKey).toBe('anthropic:claude-sonnet-5-5');
        expect(config.inferenceProfileKey).toBe('reasoning_medium');
        expect(config.anthropicThinkingBudgetTokens).toBeNull();
        expect(config.temperature).toBeNull();
        expect(config.warnings.some((warning) => warning.includes('does not support the temperature parameter'))).toBe(true);
    });

    it('applies current-model temperature policy after upgrading a legacy Anthropic override', () => {
        const config = resolveAiRequestConfig({
            preset: 'analysis',
            model: 'anthropic:claude-sonnet-4-6',
            temperature: 0.2
        });

        expect(config.provider).toBe('anthropic');
        expect(config.modelKey).toBe('anthropic:claude-sonnet-5-5');
        expect(config.anthropicThinkingBudgetTokens).toBeNull();
        expect(config.temperature).toBeNull();
        expect(config.warnings.some((warning) => warning.includes('does not support the temperature parameter'))).toBe(true);
    });

    it('uses OpenAI’s documented replacement for retired dedicated deep-research models', () => {
        const config = resolveAiRequestConfig({
            preset: 'deepResearch'
        });

        expect(config.provider).toBe('openai');
        expect(config.modelKey).toBe('openai:gpt-5.6-sol');
        expect(config.inferenceProfileKey).toBeNull();
        expect(config.reasoningEffort).toBeNull();
        expect(config.maxOutputTokens).toBe(100_000);
        expect(config.useBuiltInWebSearch).toBe(true);
        expect(config.builtInWebSearchContextSize).toBe('high');
    });

    it('upgrades a retired deep-research snapshot through its retired alias', () => {
        const config = resolveAiRequestConfig({
            preset: 'deepResearch',
            model: 'o4-mini-deep-research-2025-06-26'
        });

        expect(config.modelKey).toBe('openai:gpt-5.6-sol');
        expect(config.warnings).toContain(
            'Outdated model "openai:o4-mini-deep-research-2025-06-26" (retired) was automatically upgraded: openai:o4-mini-deep-research-2025-06-26 -> openai:o4-mini-deep-research -> openai:gpt-5.6-sol.'
        );
    });

    it('resolves creative-writing presets to the shared balanced profile without a default temperature', () => {
        const config = resolveAiRequestConfig({
            preset: 'creativeWriting',
            provider: 'openai'
        });

        expect(config.provider).toBe('openai');
        expect(config.modelKey).toBe('openai:gpt-6.2-sol');
        expect(config.inferenceProfileKey).toBe('reasoning_medium');
        expect(config.reasoningEffort).toBe('medium');
        expect(config.temperature).toBeNull();
        expect(config.maxOutputTokens).toBe(6_000);
    });

    it('clears temperature automatically for current OpenAI reasoning models that do not support it', () => {
        const config = resolveAiRequestConfig({
            preset: 'creativeWriting',
            provider: 'openai',
            temperature: 0.35
        });

        expect(config.modelKey).toBe('openai:gpt-6.2-sol');
        expect(config.inferenceProfileKey).toBe('reasoning_medium');
        expect(config.temperature).toBeNull();
        expect(config.warnings.some((warning) => warning.includes('does not support the temperature parameter'))).toBe(true);
    });

    it('supports explicit GPT-6 Astra requests without changing the cost-gated defaults', () => {
        const config = resolveAiRequestConfig({
            preset: 'agentChat',
            model: 'openai:gpt-6-astra',
            temperature: 0.35
        });

        expect(config.provider).toBe('openai');
        expect(config.modelKey).toBe('openai:gpt-6-astra');
        expect(config.reasoningEffort).toBe('high');
        expect(config.temperature).toBeNull();
        expect(config.warnings.some((warning) => warning.includes('does not support the temperature parameter'))).toBe(true);
    });

    it('lets model-profile selection control both model and default reasoning', () => {
        const config = resolveAiRequestConfig({
            preset: 'agentChat',
            provider: 'openai',
            modelProfile: 'fast'
        });

        expect(config.modelProfile).toBe('fast');
        expect(config.modelKey).toBe('openai:gpt-6-luna');
        expect(config.inferenceProfileKey).toBe('reasoning_low');
        expect(config.reasoningEffort).toBe('low');
        expect(config.overridesApplied).toContain('modelProfile');
    });

    it('supports inference-profile overrides independently from model-profile selection', () => {
        const config = resolveAiRequestConfig({
            preset: 'structuredExtraction',
            provider: 'openai',
            inferenceProfileKey: 'reasoning_high'
        });

        expect(config.modelProfile).toBe('balanced');
        expect(config.modelKey).toBe('openai:gpt-6.2-sol');
        expect(config.inferenceProfileKey).toBe('reasoning_high');
        expect(config.reasoningEffort).toBe('high');
        expect(config.overridesApplied).toContain('inferenceProfileKey');
    });

    it('follows multi-hop replacements until a current model is reached', () => {
        const config = resolveAiRequestConfig({
            preset: 'titleGeneration',
            model: 'openai:chatgpt-4o-latest',
            temperature: 0.35
        });

        expect(config.modelKey).toBe('openai:gpt-5.6-sol');
        expect(config.reasoningEffort).toBe('none');
        expect(config.temperature).toBeNull();
        expect(config.warnings).toContain(
            'Outdated model "openai:chatgpt-4o-latest" (retired) was automatically upgraded: openai:chatgpt-4o-latest -> openai:gpt-5.1-chat-latest -> openai:gpt-5.6-sol.'
        );
    });

    it('supports explicit model overrides that are not yet in the shared catalog', () => {
        const config = resolveAiRequestConfig({
            preset: 'structuredExtraction',
            model: 'openai:gpt-5.4-experimental'
        });

        expect(config.provider).toBe('openai');
        expect(config.catalogEntry).toBeNull();
        expect(config.modelKey).toBe('openai:gpt-5.4-experimental');
        expect(config.modelId).toBe('gpt-5.4-experimental');
        expect(config.maxOutputTokens).toBe(2_000);
        expect(config.warnings.some((warning) => warning.includes('not found in the shared catalog'))).toBe(true);
    });

    it('lists presets and can filter by tags', () => {
        expect(listAiRequestPresets().length).toBeGreaterThanOrEqual(10);

        const structuredPresets = listAiRequestPresets({ tags: ['structured'] }).map((preset) => preset.key);
        expect(structuredPresets).toEqual(expect.arrayContaining(['classification', 'structuredExtraction', 'visionExtraction']));
        expect(structuredPresets).not.toContain('agentChat');
    });

    it('resolves Google Gemini text presets and upgrades deprecated Gemini overrides', () => {
        const creativeWritingPremiumGoogle = resolveAiRequestConfig({
            preset: 'creativeWritingPremium',
            provider: 'google'
        });
        expect(creativeWritingPremiumGoogle.provider).toBe('google');
        expect(creativeWritingPremiumGoogle.modelKey).toBe('google:gemini-4-neon');
        expect(creativeWritingPremiumGoogle.inferenceProfileKey).toBe('reasoning_medium');
        expect(creativeWritingPremiumGoogle.reasoningEffort).toBe('medium');
        expect(creativeWritingPremiumGoogle.temperature).toBeNull();
        expect(creativeWritingPremiumGoogle.warnings).toEqual([]);

        const creativeWritingPremiumOpenAi = resolveAiRequestConfig({
            preset: 'creativeWritingPremium',
            provider: 'openai',
            temperature: 0.7
        });
        expect(creativeWritingPremiumOpenAi.provider).toBe('openai');
        expect(creativeWritingPremiumOpenAi.modelKey).toBe('openai:gpt-6.2-sol');
        expect(creativeWritingPremiumOpenAi.inferenceProfileKey).toBe('reasoning_medium');
        expect(creativeWritingPremiumOpenAi.reasoningEffort).toBe('medium');
        expect(creativeWritingPremiumOpenAi.temperature).toBeNull();

        const agentChat = resolveAiRequestConfig({
            preset: 'agentChat',
            provider: 'google'
        });
        expect(agentChat.provider).toBe('google');
        expect(agentChat.modelKey).toBe('google:gemini-4-carbon');
        expect(agentChat.inferenceProfileKey).toBe('reasoning_high');
        expect(agentChat.reasoningEffort).toBe('high');
        expect(agentChat.useToolCalling).toBe(true);
        expect(agentChat.warnings).toEqual([]);

        const analysis = resolveAiRequestConfig({
            preset: 'analysis',
            provider: 'google'
        });
        expect(analysis.modelKey).toBe('google:gemini-4-hydrogen');
        expect(analysis.reasoningEffort).toBe('medium');
        expect(analysis.temperature).toBeNull();
        expect(analysis.warnings.some((warning) => warning.includes('does not support the temperature parameter'))).toBe(true);

        const neonOverride = resolveAiRequestConfig({
            preset: 'analysis',
            model: 'google:gemini-4-neon',
            reasoningEffort: 'xhigh'
        });
        expect(neonOverride.provider).toBe('google');
        expect(neonOverride.modelKey).toBe('google:gemini-4-neon');
        expect(neonOverride.reasoningEffort).toBe('xhigh');

        const upgraded = resolveAiRequestConfig({
            preset: 'classification',
            model: 'google:models/gemini-2.5-flash'
        });
        expect(upgraded.provider).toBe('google');
        expect(upgraded.modelKey).toBe('google:gemini-3.5-flash-lite');
        expect(upgraded.warnings.some((warning) => warning.includes('(deprecated) was automatically upgraded'))).toBe(true);
    });

    it('resolves xAI Grok text presets and upgrades legacy Grok overrides', () => {
        const agentChat = resolveAiRequestConfig({
            preset: 'agentChat',
            provider: 'xai'
        });
        expect(agentChat.provider).toBe('xai');
        expect(agentChat.modelKey).toBe('xai:grok-4.7');
        expect(agentChat.inferenceProfileKey).toBe('reasoning_high');
        expect(agentChat.reasoningEffort).toBe('high');
        expect(agentChat.useToolCalling).toBe(true);
        expect(agentChat.warnings).toEqual([]);

        const analysis = resolveAiRequestConfig({
            preset: 'analysis',
            provider: 'xai'
        });
        expect(analysis.modelKey).toBe('xai:grok-4.7');
        expect(analysis.reasoningEffort).toBe('medium');
        expect(analysis.temperature).toBe(0.2);
        expect(analysis.warnings).toEqual([]);

        const title = resolveAiRequestConfig({
            preset: 'titleGeneration',
            provider: 'xai'
        });
        expect(title.modelKey).toBe('xai:grok-4-1-fast-non-reasoning');
        expect(title.reasoningEffort).toBeNull();
        expect(title.temperature).toBe(0.35);
        expect(title.warnings).toEqual([]);

        const webSearch = resolveAiRequestConfig({
            preset: 'webSearch',
            provider: 'xai'
        });
        expect(webSearch.modelKey).toBe('xai:grok-4.7');
        expect(webSearch.useBuiltInWebSearch).toBe(true);

        const upgraded = resolveAiRequestConfig({
            preset: 'analysis',
            model: 'grok-4.20'
        });
        expect(upgraded.provider).toBe('xai');
        expect(upgraded.modelKey).toBe('xai:grok-4.3');
        expect(upgraded.warnings.some((warning) => warning.includes('(legacy) was automatically upgraded'))).toBe(true);
    });
});
