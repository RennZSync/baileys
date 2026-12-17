const isTrue = (value)=>value === true || value === 'true';
export const parseProductGraphQL = (product)=>{
    const image = product.media?.images?.[0];
    return {
        id: product.id,
        imageUrls: {
            requested: image?.request_image_url ?? '',
            original: image?.original_image_url ?? ''
        },
        reviewStatus: {
            whatsapp: product.status_info?.status ?? ''
        },
        availability: 'in stock',
        name: product.name ?? '',
        retailerId: product.retailer_id ?? undefined,
        url: product.url ?? undefined,
        description: product.description ?? '',
        price: Number(product.price ?? 0),
        currency: product.currency ?? '',
        isHidden: isTrue(product.is_hidden)
    };
};
export const parseCatalogGraphQL = (response)=>{
    const catalog = response?.product_catalog;
    return {
        products: (catalog?.products ?? []).map(parseProductGraphQL),
        nextPageCursor: catalog?.paging?.after || undefined
    };
};
export const parseCollectionsGraphQL = (response)=>({
        collections: (response?.collections ?? []).map((collection)=>({
                id: collection.id,
                name: collection.name ?? '',
                products: (collection.products ?? []).map(parseProductGraphQL),
                status: {
                    status: collection.status_info?.status ?? '',
                    canAppeal: isTrue(collection.status_info?.can_appeal)
                }
            }))
    });
