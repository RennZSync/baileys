/* Form message (native flow form_message), diadaptasi dari WhiskeySockets/Baileys
   PR #3433 (commit 3d43e4f, feat/form-message). Payload a2ui_form yang sama
   juga terbukti di contoh zapo (jobasfernandes/zapo-interactive-examples,
   vinikjkkj/zapo), termasuk syarat Android: node stanza menamai flow.
   Kredit upstream dipertahankan; lisensi di LICENSE dan NOTICE.md. */
import { Boom } from '@hapi/boom';

export const FORM_NATIVE_FLOW = 'form_message';

const FORM_VERSION = '2';
const FORM_PAYLOAD_TYPE = 'a2ui_form';
const MAX_STEPS = 3;
const MAX_CHOICE_OPTIONS = 100;
const MAX_TEXT_FIELDS = 5;
const MAX_DEFAULT_LENGTH = 128;

const RESERVED_IDS = new Set(['__proto__', 'response']);

const invalid = message => new Boom(message, { statusCode: 400 });

const assertCount = (count, max, what) => {
    if (count < 1 || count > max) {
        throw invalid(`${what} from 1 to ${max}, got ${count}`);
    }
};

const assertText = (value, what) => {
    if (typeof value !== 'string' || !value.trim()) {
        throw invalid(`${what} can't be empty`);
    }
};

const buildChoice = step => {
    if (!Array.isArray(step.options)) {
        throw invalid(`Question "${step.id}" takes options from 1 to ${MAX_CHOICE_OPTIONS}, got 0`);
    }
    assertCount(step.options.length, MAX_CHOICE_OPTIONS, `Question "${step.id}" takes options`);
    const optionIds = new Set();
    for (const { id, title } of step.options) {
        assertText(id, `An option ID of question "${step.id}"`);
        assertText(title, `The title of option "${id}"`);
        if (optionIds.has(id)) {
            throw invalid(`Question "${step.id}" has the option ID "${id}" twice`);
        }
        optionIds.add(id);
    }
    const defaults = step.default === undefined ? [] : [step.default].flat();
    if (defaults.length > 1 && !step.multiple) {
        throw invalid(`Question "${step.id}" takes one default, unless multiple is set`);
    }
    const unknown = defaults.find(id => !optionIds.has(id));
    if (unknown !== undefined) {
        throw invalid(`The default "${unknown}" is not an option of question "${step.id}"`);
    }
    return {
        id: step.id,
        component: 'ChoicePicker',
        variant: step.multiple ? 'multipleSelection' : 'mutuallyExclusive',
        label: step.label,
        options: step.options.map(({ id, title }) => ({ id, title })),
        allow_custom_answer: step.allowCustomAnswer ?? false,
        default_id: step.default,
        button: step.button
    };
};

const buildText = (step, id) => {
    if (!Array.isArray(step.fields)) {
        throw invalid(`A text step takes fields from 1 to ${MAX_TEXT_FIELDS}, got 0`);
    }
    assertCount(step.fields.length, MAX_TEXT_FIELDS, 'A text step takes fields');
    return {
        id,
        component: 'InputFields',
        label: step.label,
        fields: step.fields.map(field => {
            assertText(field.label, `The label of field "${field.id}"`);
            if (field.default !== undefined && String(field.default).trim().length > MAX_DEFAULT_LENGTH) {
                throw invalid(`The default of field "${field.id}" takes up to ${MAX_DEFAULT_LENGTH} characters`);
            }
            return {
                id: field.id,
                label: field.label,
                type: 'text',
                required: field.required ?? false,
                default: field.default
            };
        }),
        button: step.button
    };
};

export const buildFormNativeFlow = form => {
    if (!form || typeof form !== 'object') {
        throw invalid('interactive.form must be an object with button and steps');
    }
    assertText(form.button, 'The button of a form');
    if (!Array.isArray(form.steps)) {
        throw invalid(`A form takes steps from 1 to ${MAX_STEPS}, got 0`);
    }
    assertCount(form.steps.length, MAX_STEPS, 'A form takes steps');
    const ids = new Set();
    for (const { id } of form.steps.flatMap(step => (step?.type === 'text' && Array.isArray(step.fields)
        ? [...(step.id ? [{ id: step.id }] : []), ...step.fields]
        : [step || {}]))) {
        assertText(id, 'The ID of a question');
        if (RESERVED_IDS.has(id)) {
            throw invalid(`"${id}" can't be the ID of a question`);
        }
        if (ids.has(id)) {
            throw invalid(`The form has the ID "${id}" twice`);
        }
        ids.add(id);
    }
    const makeId = base => {
        let id = base;
        while (ids.has(id)) {
            id += '_';
        }
        ids.add(id);
        return id;
    };
    if (form.rootId !== undefined) {
        assertText(form.rootId, 'The root ID of a form');
        if (RESERVED_IDS.has(form.rootId)) {
            throw invalid(`"${form.rootId}" can't be the root ID of a form`);
        }
    }
    const root = makeId(form.rootId || 'form');
    const steps = form.steps.map((step, index) => {
        assertText(step?.label, `The label of step ${index + 1}`);
        switch (step.type) {
            case 'choice':
                return buildChoice(step);
            case 'text':
                return buildText(step, step.id || makeId(`step_${index + 1}`));
            default:
                throw invalid(`Unknown form step type "${step.type}"; use choice or text`);
        }
    });
    return {
        buttons: [{ name: FORM_NATIVE_FLOW, buttonParamsJson: JSON.stringify({ display_text: form.button }) }],
        messageParamsJson: JSON.stringify({
            version: FORM_VERSION,
            payload: {
                type: FORM_PAYLOAD_TYPE,
                data: { root, components: [{ id: root, component: 'form', children: steps.map(({ id }) => id) }, ...steps] }
            }
        }),
        messageVersion: 1
    };
};

export const makeFormContent = options => {
    buildFormNativeFlow(options?.form);
    return {
        interactive: {
            ...(options?.header ? { header: options.header } : {}),
            body: options?.body,
            ...(options?.footer ? { footer: options.footer } : {}),
            form: options.form
        }
    };
};

export const a2uiForm = (id, children = []) => {
    assertText(id, 'The ID of a form');
    if (!Array.isArray(children) || children.some(child => typeof child !== 'string' || !child.trim())) {
        throw invalid('a2uiForm children must be an array of component IDs');
    }
    return { id, component: 'form', children: [...children] };
};

export const a2uiInputFields = (id, options = {}) => {
    assertText(id, 'The ID of an InputFields step');
    return {
        id,
        component: 'InputFields',
        label: options?.label,
        fields: Array.isArray(options?.fields)
            ? options.fields.map(field => ({
                id: field?.id,
                label: field?.label,
                type: field?.type ?? 'text',
                required: field?.required ?? false,
                default: field?.default
            }))
            : options?.fields,
        button: options?.button
    };
};

const formLabel = label => (typeof label === 'string' ? label : label?.literalString);

export const a2uiFormNativeFlow = (components, options = {}) => {
    if (!Array.isArray(components)) {
        throw invalid('a2uiFormNativeFlow takes an array of components');
    }
    const root = components.find(component => component?.component === 'form');
    const byId = new Map(components.map(component => [component?.id, component]));
    const ordered = root?.children?.length
        ? root.children.map(id => {
            const component = byId.get(id);
            if (!component) {
                throw invalid(`a2uiForm child "${id}" is not in the components`);
            }
            return component;
        })
        : components.filter(component => component !== root);
    const steps = ordered.map(component => {
        switch (component?.component) {
            case 'ChoicePicker': {
                if (component.variant !== undefined && !['mutuallyExclusive', 'multipleSelection'].includes(component.variant)) {
                    throw invalid(`Unknown ChoicePicker variant "${component.variant}"`);
                }
                return {
                    type: 'choice',
                    id: component.id,
                    label: formLabel(component.label),
                    multiple: component.variant === 'multipleSelection',
                    allowCustomAnswer: component.allow_custom_answer ?? component.allowCustomAnswer ?? false,
                    options: Array.isArray(component.options)
                        ? component.options.map(option => ({
                            id: option?.id ?? option?.value,
                            title: option?.title ?? formLabel(option?.label)
                        }))
                        : component.options,
                    default: component.default_id ?? component.default,
                    button: component.button
                };
            }
            case 'InputFields':
                for (const field of component.fields || []) {
                    if (field?.type !== undefined && field.type !== 'text') {
                        throw invalid(`InputFields field "${field.id}" type must be text, got "${field.type}"`);
                    }
                }
                return {
                    type: 'text',
                    id: component.id,
                    label: formLabel(component.label),
                    fields: component.fields,
                    button: component.button
                };
            default:
                throw invalid(`Unknown a2ui_form component "${component?.component}"; use ChoicePicker or InputFields`);
        }
    });
    return buildFormNativeFlow({ button: options?.button, rootId: root?.id, steps });
};

const isAnswers = value =>
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every(answer => typeof answer === 'string' || (Array.isArray(answer) && answer.every(item => typeof item === 'string')));

export const parseFormAnswers = params => {
    if (!isAnswers(params)) {
        return undefined;
    }
    if (Object.keys(params).length === 1 && typeof params.response === 'string') {
        try {
            const inner = JSON.parse(params.response);
            if (isAnswers(inner)) {
                return inner;
            }
        }
        catch {}
    }
    return params;
};
