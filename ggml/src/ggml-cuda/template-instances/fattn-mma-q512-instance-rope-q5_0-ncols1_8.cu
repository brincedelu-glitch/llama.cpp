// K = V rows read in place, K is turned by RoPE while it is loaded, see ggml_flash_attn_ext_set_rope.

#define GGML_CUDA_FATTN_MMA_KV_ROPE
#define ggml_cuda_flash_attn_ext_mma_f16_case ggml_cuda_flash_attn_ext_mma_kv_rope_case
#include "../fattn-mma-f16.cuh"

DECL_FATTN_MMA_F16_CASE(512, 512, 8, 8, GGML_TYPE_Q5_0, GGML_TYPE_Q5_0);
