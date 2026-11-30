<h1 align="center">
  <img src="docs/ril-model-logo.png" alt="RIL model" width="321">
</h1>

An interactive implementation of the three-compartment biokinetic model for radiation-induced lymphopenia in `ThreeCompManyTypesRecircNumerical.R`. The simulator runs in the browser without external libraries.

[Try RIL model online](https://ril-model.onrender.com/).

## Local preview

Start the server from the project root.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Open [the local preview](http://127.0.0.1:8000/).

## Model and plots

- The replenishment compartment is shared across all populations. The simulator calculates the blood and lymphatic system compartments separately for each of 1–100 lymphocyte types.
- **All types** sums the values across populations within the blood and lymphatic system compartments. **Relative** divides each curve by its own baseline after any summation, so 1 represents 100% of baseline. Curves with a zero baseline are available in **Absolute** mode.
- Absolute levels, time, and depletion and recirculation rates use the original R model’s units. The default baselines `LS0` and `Bl0` are `0.98 / N` and `0.02 / N`. Manual edits to type parameters are retained when the number of types changes. The minimum permitted value for `LS0` and `R0` is 0.0001, since those parameters appear in denominators in the original equations.
- The solver uses the matrix exponential of the coefficients for the irradiation and recovery phases. It includes the treatment endpoint `T` in the time grid when it falls within the simulation window.

The [published biokinetic model](https://doi.org/10.1016/j.ijrobp.2026.08.022) describes fast-recovering lymphocytes (FRL) and slow-recovering lymphocytes (SRL). In this extended model, the recovery kinetics of each numbered type follow its configured parameters.

## Render

Connect the Git repository as a [Render Blueprint](https://render.com/docs/infrastructure-as-code). The static site configuration is in `render.yaml`. For manual setup as a Static Site, use `true` as the build command and `public` as the publish directory.

## License

RIL model is available under the [MIT License](LICENSE).
