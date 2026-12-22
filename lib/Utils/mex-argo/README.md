# MEX Argo — @rennzsync/baileys

Decoder respons MEX `format="argo"` pakai wire type operasi:
`FetchReachoutTimelock` dan `FetchNewChatMessageCappingInfo`.
Di-import dinamis dari `lib/Socket/mex.js` pas respons argo aja.
Helper: `decodeMexArgoResponse`, `resolveMexArgoWireType`,
`registerMexArgoWireType`, `listMexArgoWireTypeNames`.
Kredit zapo (MIT) di NOTICE paket.
