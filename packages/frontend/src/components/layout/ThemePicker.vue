<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { themes, useTheme, type ThemeName } from "@/lib/theme";
import { useWinter } from "@/lib/winter";
import { Palette } from "@lucide/vue";

const { theme } = useTheme();
const { isSeason, enabled: winterEnabled, heavySnow } = useWinter();

const select = (value: unknown) => (theme.value = value as ThemeName);
</script>

<template>
	<DropdownMenu>
		<DropdownMenuTrigger as-child>
			<Button variant="ghost" size="icon" :aria-label="$t('header.theme')">
				<Palette />
			</Button>
		</DropdownMenuTrigger>
		<DropdownMenuContent align="end" class="w-52">
			<DropdownMenuLabel class="font-hud uppercase text-muted-foreground">{{
				$t("header.theme")
			}}</DropdownMenuLabel>
			<DropdownMenuSeparator />
			<DropdownMenuRadioGroup :model-value="theme" @update:model-value="select">
				<DropdownMenuRadioItem v-for="t in themes" :key="t.name" :value="t.name" class="gap-3">
					<span class="flex shrink-0 border border-foreground/20">
						<span
							v-for="color in t.colors"
							:key="color"
							class="size-3"
							:style="{ backgroundColor: color }"
						/>
					</span>
					<span class="font-hud uppercase">{{ t.label }}</span>
				</DropdownMenuRadioItem>
			</DropdownMenuRadioGroup>

			<template v-if="isSeason">
				<DropdownMenuSeparator />
				<DropdownMenuCheckboxItem v-model="winterEnabled" class="font-hud uppercase" @select.prevent>
					{{ $t("header.winter") }}
				</DropdownMenuCheckboxItem>
				<DropdownMenuCheckboxItem
					v-if="winterEnabled"
					v-model="heavySnow"
					class="font-hud uppercase"
					@select.prevent
				>
					{{ $t("header.heavySnow") }}
				</DropdownMenuCheckboxItem>
			</template>
		</DropdownMenuContent>
	</DropdownMenu>
</template>
