#include <algorithm>
#include <cstdint>

#include "argmax.cuh"
#include "common-context.cuh"
#include "common-reduce.cuh"
#include "sum.cuh"

static __global__ void argmax_f32(const float * __restrict__ x, int32_t * __restrict__ dst, const int64_t ncols) {
    const int64_t row = blockIdx.x;

    float maxval = -INFINITY;
    int   argmax = -1;
    const float * rowx = x + row * ncols;

    for (int32_t col = threadIdx.x; col < ncols; col += blockDim.x) {
        const float val = rowx[col];
        if (val > maxval || (argmax < 0 && val == maxval)) {
            maxval = val;
            argmax = col;
        }
    }

#pragma unroll
    for (int offset = WARP_SIZE/2; offset > 0; offset >>= 1) {
        const float val = ggml_cuda_shfl_xor(maxval, offset, WARP_SIZE);
        const int   col = ggml_cuda_shfl_xor(argmax, offset, WARP_SIZE);
        if (val > maxval) {
            maxval = val;
            argmax = col;
        }
    }

    const int n_warps = blockDim.x / WARP_SIZE;
    const int lane_id = threadIdx.x % WARP_SIZE;
    const int warp_id = threadIdx.x / WARP_SIZE;
    if (n_warps > 1) {
        constexpr int    max_warps = 1024 / WARP_SIZE;
        __shared__ float shared_maxval[max_warps];
        __shared__ int   shared_argmax[max_warps];
        if (lane_id == 0) {
            shared_maxval[warp_id] = maxval;
            shared_argmax[warp_id] = argmax;
        }

        __syncthreads();

        if (warp_id == 0) {
            if (lane_id < n_warps) {
                maxval = shared_maxval[lane_id];
                argmax = shared_argmax[lane_id];
            }
#pragma unroll
            for (int offset = WARP_SIZE/2; offset > 0; offset >>= 1) {
                const float val = ggml_cuda_shfl_xor(maxval, offset, WARP_SIZE);
                const int   col = ggml_cuda_shfl_xor(argmax, offset, WARP_SIZE);
                if (val > maxval) {
                    maxval = val;
                    argmax = col;
                }
            }
        }
    }

    if (warp_id == 0 && lane_id == 0) {
        dst[row] = argmax;
    }
}

// ggml_top1_split: the result of argmax_f32 as bytes in the values of the device, zeros in those of the others
static __global__ void top1_pack(
        const float * __restrict__ x, const int32_t * __restrict__ col, float * __restrict__ dst, const int n, const int dev, const int first) {
    const int i = threadIdx.x;
    if (i >= n) {
        return;
    }
    float y = 0.0f;
    if (i / GGML_TOP1_STRIDE == dev) {
        const int      k     = i % GGML_TOP1_STRIDE;
        const uint32_t bits  = __float_as_uint(x[*col]);
        const uint32_t index = (uint32_t) (*col + first);
        y = k < 4 ? (float) ((bits >> (8*k)) & 0xff) : k < 7 ? (float) ((index >> (8*(k - 4))) & 0xff) : 1.0f;
    }
    dst[i] = y;
}

void ggml_cuda_argmax(ggml_backend_cuda_context & ctx, ggml_tensor * dst) {
    const ggml_tensor * src0 = dst->src[0];

    if (ggml_get_op_params_i32(dst, 0) == 1) {
        GGML_ASSERT(src0->type == GGML_TYPE_F32 && ggml_is_contiguous(src0));
        const int n = (int) ggml_nelements(dst);
        if (src0->ne[0] == 0) {
            CUDA_CHECK(cudaMemsetAsync(dst->data, 0, ggml_nbytes(dst), ctx.stream()));
            return;
        }
        ggml_cuda_pool_alloc<int32_t> col(ctx.pool(), 1);
        const int num_threads = (int) std::min<int64_t>(1024, (src0->ne[0] + WARP_SIZE - 1) / WARP_SIZE * WARP_SIZE);
        argmax_f32<<<1, num_threads, 0, ctx.stream()>>>((const float *) src0->data, col.get(), src0->ne[0]);
        top1_pack<<<1, n, 0, ctx.stream()>>>((const float *) src0->data, col.get(), (float *) dst->data, n,
                ggml_get_op_params_i32(dst, 1), ggml_get_op_params_i32(dst, 2));
        return;
    }

    GGML_ASSERT(src0->type == GGML_TYPE_F32);
    GGML_ASSERT( dst->type == GGML_TYPE_I32);

    GGML_ASSERT(ggml_is_contiguous(src0));

    const int64_t ne00  = src0->ne[0];
    const int64_t nrows = ggml_nrows(src0);

    const float * src0_d = (const float *) src0->data;
    int32_t     * dst_d  = (int32_t     *) dst->data;

    cudaStream_t stream = ctx.stream();

    const int64_t num_blocks = nrows;
    const int64_t num_threads = std::min<int64_t>(1024, (ne00 + WARP_SIZE - 1) / WARP_SIZE * WARP_SIZE);
    const dim3 blocks_dim(num_threads, 1, 1);
    const dim3 blocks_num(num_blocks, 1, 1);

    argmax_f32<<<blocks_num, blocks_dim, 0, stream>>>(src0_d, dst_d, ne00);
}
