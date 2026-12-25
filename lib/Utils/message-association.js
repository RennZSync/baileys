import { proto } from '../../WAProto/index.js';

export const WA_ASSOCIATION_TYPES = Object.freeze({
    ...proto.MessageAssociation.AssociationType,
    STREAMED_HEVC_VIDEO_DUAL_UPLOAD: 25,
    AVIF_IMAGE_DUAL_UPLOAD: 26
});

const NAME_BY_VALUE = new Map(
    Object.entries(WA_ASSOCIATION_TYPES)
        .filter(([name]) => !/^\d+$/.test(name))
        .map(([name, value]) => [value, name])
);

export const getWaAssociationTypeName = value => NAME_BY_VALUE.get(Number(value));

export const WA_MEDIA_VARIANT_ASSOCIATIONS = Object.freeze([
    WA_ASSOCIATION_TYPES.HD_IMAGE_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.HD_VIDEO_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.HEVC_VIDEO_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.AV1_VIDEO_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.STREAMED_HD_VIDEO_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.STREAMED_HEVC_VIDEO_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.ORIGINAL_VIDEO_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.ORIGINAL_IMAGE_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.AVIF_IMAGE_DUAL_UPLOAD,
    WA_ASSOCIATION_TYPES.MOTION_PHOTO
]);

export const isWaMediaVariantAssociation = value =>
    WA_MEDIA_VARIANT_ASSOCIATIONS.includes(Number(value));
