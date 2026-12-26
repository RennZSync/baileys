import { Boom } from '@hapi/boom';

export const GALAXY_FLOW_COMPONENT_TYPES = Object.freeze([
    'TextHeading',
    'TextSubheading',
    'TextBody',
    'TextCaption',
    'RichText',
    'TextInput',
    'TextArea',
    'Dropdown',
    'RadioButtonsGroup',
    'CheckboxGroup',
    'ChipsSelector',
    'DatePicker',
    'CalendarPicker',
    'OptIn',
    'Image',
    'EmbeddedLink',
    'NavigationList',
    'Footer'
]);

const INPUT_TYPES = new Set([
    'TextInput',
    'TextArea',
    'Dropdown',
    'RadioButtonsGroup',
    'CheckboxGroup',
    'ChipsSelector',
    'DatePicker',
    'CalendarPicker',
    'OptIn'
]);

const CHOICE_TYPES = new Set(['Dropdown', 'RadioButtonsGroup', 'CheckboxGroup', 'ChipsSelector']);
const TEXT_INPUT_TYPES = new Set(['text', 'number', 'email', 'phone', 'password', 'passcode']);
const MAX_SCREENS = 100;
const MAX_COMPONENTS = 50;
const MAX_CHOICES = 20;

const bad = message => new Boom(message, { statusCode: 400 });

const needString = (value, label) => {
    if (typeof value !== 'string' || value.trim() === '') {
        throw bad(`${label} wajib string tidak kosong`);
    }
    return value;
};

const choiceSource = (options, label) => {
    if (!Array.isArray(options) || !options.length || options.length > MAX_CHOICES) {
        throw bad(`${label} butuh 1-${MAX_CHOICES} pilihan`);
    }
    return options.map(option => {
        if (typeof option === 'string') {
            return { id: option, title: option };
        }
        return {
            id: needString(String(option?.id ?? ''), `${label} id pilihan`),
            title: needString(option?.title ?? option?.label, `${label} title pilihan`),
            ...(option.description ? { description: option.description } : {})
        };
    });
};

export const buildGalaxyComponent = field => {
    const type = field?.type;
    if (!GALAXY_FLOW_COMPONENT_TYPES.includes(type)) {
        throw bad(`type komponen Galaxy tidak dikenal: ${type}`);
    }
    if (type === 'Footer') {
        throw bad('Footer dibuat otomatis dari footerLabel/next, jangan taruh manual');
    }
    if (!INPUT_TYPES.has(type)) {
        return { type, text: needString(field.text, `${type} text`) };
    }
    const name = needString(field.name, `${type} name`);
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
        throw bad(`${type} name hanya huruf, angka, underscore, diawali huruf/underscore: ${name}`);
    }
    const component = { type, name, label: needString(field.label ?? field.title, `${type} label`) };
    if (field.required !== undefined) {
        component.required = !!field.required;
    }
    if (CHOICE_TYPES.has(type)) {
        component['data-source'] = choiceSource(field.options ?? field.choices, type);
    }
    if (type === 'TextInput') {
        const inputType = field.inputType ?? 'text';
        if (!TEXT_INPUT_TYPES.has(inputType)) {
            throw bad(`TextInput inputType harus salah satu: ${[...TEXT_INPUT_TYPES].join(', ')}`);
        }
        component['input-type'] = inputType;
    }
    if (field.helperText) {
        component['helper-text'] = field.helperText;
    }
    return component;
};

const screenId = (value, index) => {
    const id = value ?? `SCREEN_${String.fromCharCode(65 + (index % 26))}${index >= 26 ? '_' + String.fromCharCode(65 + Math.floor(index / 26) - 1) : ''}`;
    if (!/^[A-Za-z_]+$/.test(id) || id.toLowerCase() === 'success') {
        throw bad(`id screen hanya huruf dan underscore, SUCCESS reserved: ${id}`);
    }
    return id;
};

export const buildGalaxyFlowJson = options => {
    const screens = options?.screens;
    if (!Array.isArray(screens) || !screens.length || screens.length > MAX_SCREENS) {
        throw bad(`Galaxy form butuh 1-${MAX_SCREENS} screens`);
    }
    const names = new Set();
    const ids = screens.map((screen, index) => screenId(screen.id, index));
    if (new Set(ids).size !== ids.length) {
        throw bad('id screen Galaxy tidak boleh dobel');
    }
    const carried = [];
    const built = screens.map((screen, index) => {
        const last = index === screens.length - 1;
        const fields = screen.fields ?? screen.components ?? [];
        if (!Array.isArray(fields) || !fields.length || fields.length + 1 > MAX_COMPONENTS) {
            throw bad(`screen ${ids[index]} butuh 1-${MAX_COMPONENTS - 1} fields`);
        }
        const components = fields.map(buildGalaxyComponent);
        const own = components.filter(c => INPUT_TYPES.has(c.type)).map(c => c.name);
        for (const name of own) {
            if (names.has(name)) {
                throw bad(`name field Galaxy dobel: ${name}`);
            }
            names.add(name);
        }
        const data = {};
        for (const name of carried) {
            data[name] = { type: 'string', __example__: '' };
        }
        const payload = {};
        for (const name of [...carried, ...own]) {
            payload[name] = `\${form.${name}}`;
        }
        const action = last
            ? { name: 'complete', payload }
            : {
                name: 'navigate',
                next: { type: 'screen', name: ids[index + 1] },
                payload
            };
        carried.push(...own);
        return {
            id: ids[index],
            title: needString(screen.title ?? options.title ?? 'Form', `screen ${ids[index]} title`),
            ...(last ? { terminal: true, success: true } : {}),
            ...(Object.keys(data).length ? { data } : {}),
            layout: {
                type: 'SingleColumnLayout',
                children: [{
                    type: 'Form',
                    name: 'form',
                    children: [
                        ...components,
                        {
                            type: 'Footer',
                            label: screen.footerLabel ?? (last ? options.submitLabel ?? 'Submit' : 'Next'),
                            'on-click-action': action
                        }
                    ]
                }]
            }
        };
    });
    return {
        version: options.version ?? '7.3',
        ...(options.dataApiVersion ? { data_api_version: options.dataApiVersion } : {}),
        screens: built
    };
};

export const buildGalaxyFlowButton = options => {
    const flowId = options?.flowId ?? options?.flow_id;
    const flowName = options?.flowName ?? options?.flow_name;
    if (!flowId && !flowName) {
        throw bad('galaxy_message butuh flowId atau flowName dari WhatsApp Business Manager, form tidak bisa didefinisikan inline di payload');
    }
    if (flowId && flowName) {
        throw bad('galaxy_message pakai flowId atau flowName, jangan dua-duanya');
    }
    const action = options.flowAction ?? options.flow_action ?? 'navigate';
    if (!['navigate', 'data_exchange'].includes(action)) {
        throw bad('galaxy_message flowAction harus navigate atau data_exchange');
    }
    const screen = options.screen ?? options.flowActionPayload?.screen ?? options.flow_action_payload?.screen;
    const data = options.data ?? options.flowActionPayload?.data ?? options.flow_action_payload?.data;
    if (action === 'navigate' && !screen) {
        throw bad('galaxy_message navigate butuh screen awal');
    }
    if (action === 'data_exchange' && screen) {
        throw bad('galaxy_message data_exchange tidak boleh membawa screen, endpoint yang menentukan');
    }
    const params = {
        mode: options.mode ?? 'published',
        flow_message_version: String(options.flowMessageVersion ?? options.flow_message_version ?? '3'),
        flow_token: options.flowToken ?? options.flow_token ?? 'unused',
        ...(flowId ? { flow_id: String(flowId) } : { flow_name: flowName }),
        flow_cta: options.cta ?? options.flowCta ?? options.flow_cta ?? 'Open form',
        flow_action: action,
        flow_action_payload: {
            ...(screen ? { screen } : {}),
            ...(data ? { data } : {})
        },
        ...(options.flowMetadata ?? options.flow_metadata
            ? { flow_metadata: options.flowMetadata ?? options.flow_metadata }
            : {})
    };
    return { name: 'galaxy_message', buttonParamsJson: JSON.stringify(params) };
};

export const makeGalaxyFormContent = options => ({
    interactive: {
        ...(options?.header ? { header: options.header } : {}),
        body: needString(options?.body, 'Galaxy form body'),
        ...(options.footer ? { footer: options.footer } : {}),
        nativeFlow: { buttons: [buildGalaxyFlowButton(options)] }
    }
});

export const parseGalaxyFormResponse = message => {
    const content = message?.message ?? message;
    const flow = content?.interactiveResponseMessage?.nativeFlowResponseMessage;
    if (!flow) {
        return undefined;
    }
    let params;
    try {
        params = flow.paramsJson ? JSON.parse(flow.paramsJson) : undefined;
    }
    catch {
        params = undefined;
    }
    const response = params?.response_json ?? params?.responseJson;
    let answers;
    if (typeof response === 'string') {
        try {
            answers = JSON.parse(response);
        }
        catch {
            answers = undefined;
        }
    }
    else if (response && typeof response === 'object') {
        answers = response;
    }
    return {
        name: flow.name ?? '',
        version: flow.version,
        params,
        answers,
        flowToken: answers?.flow_token ?? params?.flow_token
    };
};
