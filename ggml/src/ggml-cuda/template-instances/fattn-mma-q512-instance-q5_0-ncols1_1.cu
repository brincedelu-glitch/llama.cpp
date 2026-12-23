// Head size 512 with K/V read in place, see ggml_cuda_flash_attn_ext_mma_q512_native in fattn.cu.

#include "../fattn-mma-f16.cuh"

DECL_FATTN_MMA_F16_CASE(512, 512, 1, 8, GGML_TYPE_Q5_0, GGML_TYPE_Q5_0);
