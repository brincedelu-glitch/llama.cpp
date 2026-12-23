// Head size 256 with K/V read in place, see ggml_cuda_fa_mma_q256_native in fattn.cu.

#define GGML_CUDA_FATTN_MMA_Q256
#include "../fattn-mma-f16.cuh"

DECL_FATTN_MMA_F16_CASE(256, 256, 4, 2, GGML_TYPE_Q8_0, GGML_TYPE_Q8_0);
