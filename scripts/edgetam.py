"""Turns EdgeTAM (Meta, Apache 2.0) into the files that Offrame runs on the device.

    python scripts/edgetam.py <clone of facebookresearch/EdgeTAM> <folder for the files>

Each file does one thing: see a picture, bring to mind what came before, draw the mask, keep it in memory.
At 1024 points a side they do the same sums as the original. They also take smaller pictures, which is much faster:
what changes with the size is only where each thing is, and that is written by a file of its own.
"""

import argparse
import os
import sys

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn


def load(sSource, sTarget):
    sys.path.insert(0, sSource)
    import timm
    from hydra import compose, initialize_config_dir
    from hydra.core.global_hydra import GlobalHydra
    from hydra.utils import instantiate
    from omegaconf import OmegaConf

    # The weights of the trunk come in the file of EdgeTAM: they are not fetched again from anywhere
    import sam2.modeling.backbones.timm as trunk

    fnCreate = timm.create_model
    trunk.create_model = lambda sName, pretrained=True, **mOptions: fnCreate(sName, pretrained=False, **mOptions)
    GlobalHydra.instance().clear()
    with initialize_config_dir(config_dir=os.path.join(os.path.abspath(sSource), "sam2/configs"), version_base=None):
        oConfig = compose(config_name="edgetam", overrides=[f"++model._target_={sTarget}", "++model.sam_mask_decoder_extra_args.dynamic_multimask_via_stability=true", "++model.sam_mask_decoder_extra_args.dynamic_multimask_stability_delta=0.05", "++model.sam_mask_decoder_extra_args.dynamic_multimask_stability_thresh=0.98", "++model.binarize_mask_from_pts_for_mem_enc=true"])
    OmegaConf.resolve(oConfig)
    oModel = instantiate(oConfig.model, _recursive_=True)
    oModel.load_state_dict(torch.load(os.path.join(sSource, "checkpoints/edgetam.pt"), map_location="cpu", weights_only=True)["model"])
    return oModel.eval()


def waves(line, count):
    """A place from 0 to 2π, in waves from the longest to the shortest."""
    sizes = 10000 ** (2 * (torch.arange(count) // 2) / count)
    parts = line.unsqueeze(1) / sizes
    return torch.stack((parts[:, 0::2].sin(), parts[:, 1::2].cos()), dim=2).flatten(1)


class Places(nn.Module):
    """Where each square of the picture is, as each part wants it written. The squares are 16 points wide."""

    def __init__(self, oModel):
        super().__init__()
        self.register_buffer("grid", oModel.sam_prompt_encoder.pe_layer.positional_encoding_gaussian_matrix)

    def forward(self, steps, side):
        count = steps.shape[0]

        def spread(by_row, by_column):
            return torch.cat((by_row.unsqueeze(1).expand(-1, count, -1), by_column.unsqueeze(0).expand(count, -1, -1)), dim=-1)

        line = (steps + 1) / (side + 1e-6) * (2 * np.pi)
        large, small = waves(line, 128), waves(line, 32)
        middle = (steps + 0.5) / side
        drawn = spread(middle.unsqueeze(1), middle.unsqueeze(1)).flip(-1)
        drawn = (2 * drawn - 1) @ self.grid * (2 * np.pi)
        # It learnt with 64 squares a side: with fewer of them, each one takes the place of several
        turn = (middle * 64 - 0.5).unsqueeze(1) / 10000 ** (torch.arange(0, 256, 4) / 256)
        turns = torch.cat((turn.unsqueeze(0).expand(count, -1, -1), turn.unsqueeze(1).expand(-1, count, -1)), dim=-1).flatten(0, 1)
        return tuple(
            one.to(torch.float16)
            for one in (
                0.1 * spread(large, large).flatten(0, 1).unsqueeze(0),
                turns.cos(),
                turns.sin(),
                torch.cat((drawn.sin(), drawn.cos()), dim=-1).permute(2, 0, 1).unsqueeze(0),
                spread(small, small).permute(2, 0, 1).unsqueeze(0),
            )
        )


class See(nn.Module):
    """A square picture, from 0 to 1, into what the rest of the model understands."""

    def __init__(self, oModel):
        super().__init__()
        from timm.utils.model import reparameterize_model

        self.trunk = reparameterize_model(oModel.image_encoder.trunk)
        self.neck = oModel.image_encoder.neck
        self.toFine = oModel.sam_mask_decoder.conv_s0
        self.toMiddle = oModel.sam_mask_decoder.conv_s1
        self.register_buffer("mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1))
        self.register_buffer("spread", 1 / torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1))

    def forward(self, picture):
        aSeen = self.trunk((picture - self.mean) * self.spread)
        fine, middle, coarse, far = (self.neck.convs[3 - i](aSeen[i]) for i in range(4))
        coarse = coarse + F.interpolate(far, scale_factor=2.0, mode="nearest")
        return self.toFine(fine), self.toMiddle(middle), coarse


def turned(x, cos, sin):
    a, b = x.chunk(2, dim=-1)
    return torch.cat((a * cos - b * sin, a * sin + b * cos), dim=-1)


class Attend(nn.Module):
    """Attention with turned positions. The channels are put in order beforehand, so that turning is a plain sum."""

    def __init__(self, oFrom):
        super().__init__()
        iSize = oFrom.q_proj.out_features
        aOrder = torch.cat((torch.arange(0, iSize, 2), torch.arange(1, iSize, 2)))
        for sName in ("q_proj", "k_proj"):
            oLine = getattr(oFrom, sName)
            oSorted = nn.Linear(oLine.in_features, iSize)
            oSorted.weight.data, oSorted.bias.data = oLine.weight.data[aOrder].clone(), oLine.bias.data[aOrder].clone()
            setattr(self, sName, oSorted)
        self.v_proj, self.out_proj, self.scale = oFrom.v_proj, oFrom.out_proj, iSize**-0.5

    def mix(self, q, k, v):
        return self.out_proj(torch.softmax((q * self.scale) @ k.transpose(-1, -2), dim=-1) @ v)


class Remember(nn.Module):
    """What is seen now, in the light of what was kept from the frames before."""

    def __init__(self, oModel):
        super().__init__()
        self.layers = oModel.memory_attention.layers
        self.norm = oModel.memory_attention.norm
        self.own = nn.ModuleList(Attend(oLayer.self_attn) for oLayer in self.layers)
        self.past = nn.ModuleList(Attend(oLayer.cross_attn_image) for oLayer in self.layers)
        with torch.no_grad():
            oWhere = oModel.spatial_perceiver.position_encoding(torch.zeros(1, 64, 16, 16)).flatten(2).transpose(1, 2)
            self.register_buffer("where", torch.cat((torch.zeros(1, 256, 64), oWhere), dim=1))
        self.register_buffer("when", oModel.maskmem_tpos_enc.data.flip(0).view(7, 1, 64))
        mThere = oModel.memory_attention.layers[0].cross_attn_image.freqs_cis_k
        # Half of what is kept of a frame has no place in it: turning it by nothing leaves it as it is
        self.register_buffer("thereCos", torch.cat((torch.ones(256, 128), mThere.real)))
        self.register_buffer("thereSin", torch.cat((torch.zeros(256, 128), mThere.imag)))

    def forward(self, coarse, memories, ages, pointers, place, cos, sin):
        x = coarse.flatten(2).transpose(1, 2) + place
        placed = memories + self.where + self.when[ages]
        loose = pointers.reshape(1, -1, 64)
        everything = torch.cat((memories.reshape(1, -1, 64), loose), dim=1)
        for oLayer, oOwn, oPast in zip(self.layers, self.own, self.past):
            y = oLayer.norm1(x)
            x = x + oOwn.mix(turned(oOwn.q_proj(y), cos, sin), turned(oOwn.k_proj(y), cos, sin), oOwn.v_proj(y))
            y = oLayer.norm2(x)
            k = torch.cat((turned(oPast.k_proj(placed), self.thereCos, self.thereSin).reshape(1, -1, 256), oPast.k_proj(loose)), dim=1)
            x = x + oPast.mix(turned(oPast.q_proj(y), cos, sin), k, oPast.v_proj(everything))
            x = x + oLayer.linear2(torch.relu(oLayer.linear1(oLayer.norm3(x))))
        return self.norm(x).transpose(1, 2).reshape(coarse.shape)


class Draw(nn.Module):
    """The mask of what was pointed at or, with nothing pointed at, of what was being followed."""

    def __init__(self, oModel):
        super().__init__()
        self.decoder = oModel.sam_mask_decoder
        self.toPointer = oModel.obj_ptr_proj
        oPrompt = oModel.sam_prompt_encoder
        self.register_buffer("alone", oModel.no_mem_embed.data.view(1, 256, 1, 1))
        self.register_buffer("lost", oModel.no_obj_ptr.data)
        self.register_buffer("grid", oPrompt.pe_layer.positional_encoding_gaussian_matrix)
        self.register_buffer("nothing", oPrompt.not_a_point_embed.weight.data)
        self.register_buffer("out", oPrompt.point_embeddings[0].weight.data)
        self.register_buffer("into", oPrompt.point_embeddings[1].weight.data)
        self.register_buffer("unmasked", oPrompt.no_mask_embed.weight.data.view(1, 256, 1, 1))

    def forward(self, coarse, middle, fine, points, labels, first, place):
        """The points go from -1 to 1."""
        places = points @ self.grid * (2 * np.pi)
        kind = labels.unsqueeze(-1)
        is_in, is_out = (kind == 1).to(points.dtype), (kind == 0).to(points.dtype)
        real = is_in + is_out
        tokens = torch.cat((places.sin(), places.cos()), dim=-1) * real + self.nothing * (1 - real) + self.into * is_in + self.out * is_out
        tokens = torch.cat((tokens, self.nothing.unsqueeze(0)), dim=1)
        masks, quality, marks, there = self.decoder.predict_masks(
            image_embeddings=coarse + first * self.alone, image_pe=place, sparse_prompt_embeddings=tokens, dense_prompt_embeddings=self.unmasked, repeat_image=False, high_res_features=[fine, middle]
        )
        # One point can mean a shirt or the person wearing it: three guesses, and the best one is taken
        best = quality[:, 1:].argmax(dim=-1) + 1
        flat = masks[:, 0].flatten(1)
        steady = (flat > 0.05).to(points.dtype).sum(-1) >= 0.98 * (flat > -0.05).to(points.dtype).sum(-1)
        few = real.sum(dim=(1, 2)) < 1.5
        chosen = torch.where(few | ~steady, best, torch.zeros_like(best))
        pointer = self.toPointer(marks[0][torch.where(few, best, torch.zeros_like(best))])
        seen = (there > 0).to(points.dtype)
        mask = masks[0][chosen].unsqueeze(0) * seen - 1024 * (1 - seen)
        return mask, pointer * seen + self.lost * (1 - seen), there, quality[0][chosen]


class Keep(nn.Module):
    """A frame and its mask, in the little that is worth keeping of them."""

    def __init__(self, oModel):
        super().__init__()
        self.encoder = oModel.memory_encoder
        self.perceiver = oModel.spatial_perceiver

    def forward(self, coarse, mask, pointed, place):
        mask = F.interpolate(mask, scale_factor=4.0, mode="bilinear", align_corners=False)
        mask = pointed * (mask > 0).to(mask.dtype) + (1 - pointed) * torch.sigmoid(mask)
        x = self.encoder.pix_feat_proj(coarse) + self.encoder.mask_downsampler(mask * 20 - 10)
        x = self.encoder.out_proj(self.encoder.fuser(x))
        # The same little squares whatever the size of the picture: 16 a side, each one with what there is inside it
        count = x.shape[-1] // 16
        inside = x.permute(0, 2, 3, 1).reshape(16, count, 16, count, 64).transpose(1, 2).reshape(256, count * count, 64)
        near = self.perceiver.latents_2d.unsqueeze(1)
        for oLayer in self.perceiver.layers:
            near = oLayer(near, inside)
        return torch.cat((self.perceiver.forward_1d(x, place)[0], self.perceiver.norm(near.reshape(1, 256, 64))), dim=1)


SIDE = 48


def parts(oModel):
    """Each part, with an example of what goes in, the names of what comes out and which sizes may change."""
    iSquares = SIDE * SIDE
    coarse, middle, fine = torch.randn(1, 256, SIDE, SIDE), torch.randn(1, 64, SIDE * 2, SIDE * 2), torch.randn(1, 32, SIDE * 4, SIDE * 4)
    mSeen = {"coarse": (2, 3), "middle": (2, 3), "fine": (2, 3)}
    return {
        "places": (Places(oModel), {"steps": torch.arange(SIDE).float(), "side": torch.tensor([float(SIDE)])}, ["seen", "cos", "sin", "drawn", "kept"], {"steps": (0,)}),
        "see": (See(oModel), {"picture": torch.rand(1, 3, SIDE * 16, SIDE * 16)}, ["fine", "middle", "coarse"], {"picture": (2, 3)}),
        "remember": (Remember(oModel), {"coarse": coarse, "memories": torch.randn(3, 512, 64), "ages": torch.tensor([0, 1, 2]), "pointers": torch.randn(5, 256), "place": torch.randn(1, iSquares, 256), "cos": torch.randn(iSquares, 128), "sin": torch.randn(iSquares, 128)}, ["informed"], {"coarse": (2, 3), "memories": (0,), "ages": (0,), "pointers": (0,), "place": (1,), "cos": (0,), "sin": (0,)}),
        "draw": (Draw(oModel), {**{"coarse": coarse, "middle": middle, "fine": fine}, "points": torch.rand(1, 2, 2), "labels": torch.tensor([[1.0, 0.0]]), "first": torch.ones(1), "place": torch.randn(1, 256, SIDE, SIDE)}, ["mask", "pointer", "there", "quality"], {**mSeen, "points": (1,), "labels": (1,), "place": (2, 3)}),
        "keep": (Keep(oModel), {"coarse": coarse, "mask": torch.randn(1, 1, SIDE * 4, SIDE * 4), "pointed": torch.ones(1), "place": torch.randn(1, 64, SIDE, SIDE)}, ["memory"], {"coarse": (2, 3), "mask": (2, 3), "place": (2, 3)}),
    }


def export(oModel, sFolder):
    import onnx
    from onnxruntime.transformers.float16 import convert_float_to_float16

    for sName, (oPart, mInputs, aOutputs, mSizes) in parts(oModel).items():
        oPart.eval()
        sWhole = os.path.join(sFolder, f"{sName}.fp32.onnx")
        mDynamic = {sIn: {i: torch.export.Dim.DYNAMIC for i in mSizes.get(sIn, ())} for sIn in mInputs}
        oProgram = torch.onnx.export(oPart, kwargs=mInputs, input_names=list(mInputs), output_names=aOutputs, dynamic_shapes=mDynamic, opset_version=18, dynamo=True, external_data=False, verbose=False)
        oProgram.optimize()
        oProgram.save(sWhole, external_data=False)
        # The places are worked out with whole numbers, and only the result is cut in half
        oHalf = onnx.load(sWhole) if sName == "places" else convert_float_to_float16(onnx.load(sWhole), keep_io_types=False, disable_shape_infer=False)
        onnx.save(oHalf, os.path.join(sFolder, f"{sName}.onnx"))
        from collections import Counter
        print(sName, os.path.getsize(sWhole), os.path.getsize(os.path.join(sFolder, f"{sName}.onnx")), dict(Counter(oNode.op_type for oNode in oHalf.graph.node)))


if __name__ == "__main__":
    oParser = argparse.ArgumentParser()
    oParser.add_argument("source")
    oParser.add_argument("folder")
    oChoice = oParser.parse_args()
    os.makedirs(oChoice.folder, exist_ok=True)
    with torch.no_grad():
        export(load(oChoice.source, "sam2.modeling.sam2_base.SAM2Base"), oChoice.folder)
