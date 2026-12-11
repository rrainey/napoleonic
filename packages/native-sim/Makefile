CXX ?= g++
NVCC ?= $(shell which nvcc 2>/dev/null || echo /usr/local/cuda/bin/nvcc)
CUDA_ARCH ?= sm_120

CXXFLAGS = -O3 -march=native -ffp-contract=off -std=c++20 -pthread -Wall -Wextra -Iinclude
NVCCFLAGS = -O3 -arch=$(CUDA_ARCH) --fmad=false -std=c++20 -Iinclude

BUILD_DIR = build
CPU_BIN = $(BUILD_DIR)/austerlitz_sim
CUDA_BIN = $(BUILD_DIR)/austerlitz_cuda
TRAIN_BIN = $(BUILD_DIR)/train_value_net
TRAIN_V2_BIN = $(BUILD_DIR)/train_value_net_v2
HEADERS = include/austerlitz_engine.hpp include/fast_policies.hpp include/expectimax_policy.hpp include/value_net.hpp include/json_min.hpp include/scenario_loader.hpp

.PHONY: all cpu cuda trainer clean

all: cpu cuda trainer

cpu: $(CPU_BIN)

cuda: $(CUDA_BIN)

trainer: $(TRAIN_BIN) $(TRAIN_V2_BIN)

$(BUILD_DIR):
	mkdir -p $(BUILD_DIR)

$(CPU_BIN): src/austerlitz_sim.cpp $(HEADERS) | $(BUILD_DIR)
	$(CXX) $(CXXFLAGS) src/austerlitz_sim.cpp -o $(CPU_BIN)

$(CUDA_BIN): cuda/austerlitz_cuda.cu include/austerlitz_engine.hpp include/fast_policies.hpp include/json_min.hpp include/scenario_loader.hpp | $(BUILD_DIR)
	$(NVCC) $(NVCCFLAGS) cuda/austerlitz_cuda.cu -o $(CUDA_BIN)

$(TRAIN_BIN): cuda/train_value_net.cu | $(BUILD_DIR)
	$(NVCC) -O3 -arch=$(CUDA_ARCH) -std=c++20 cuda/train_value_net.cu -o $(TRAIN_BIN)

$(TRAIN_V2_BIN): cuda/train_value_net_v2.cu | $(BUILD_DIR)
	$(NVCC) -O3 -arch=$(CUDA_ARCH) -std=c++20 cuda/train_value_net_v2.cu -o $(TRAIN_V2_BIN)

clean:
	rm -rf $(BUILD_DIR)
