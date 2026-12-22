export const WA_MEX_ARGO_WIRE_POOL = 'data|xwa2_message_capping_info|total_quota|Int|used_quota|cycle_start_timestamp|String|cycle_end_timestamp|server_sent_timestamp|ote_status|XWA2MessageCappingOTEStatus|mv_status|XWA2MessageCappingMVStatus|capping_status|XWA2MessageCappingStatus|errors|extensions|xwa2_fetch_account_reachout_timelock|is_active|time_enforcement_ends|enforcement_type|XWA2ReachoutTimelockType';

export const WA_MEX_ARGO_WIRE_TYPES = Object.freeze({
    FetchNewChatMessageCappingInfo: 'r3;0;?r1;1;?r8;2;n3;I4;n3;I5;b6;S7;b6;S8;b6;S9;ba;Sb;bc;Sd;be;Sf?*Eg?X',
    FetchReachoutTimelock: 'r3;0;?r1;h;r3;i;Bj;?b6;Sk;?bl;Sf?*Eg?X'
});
